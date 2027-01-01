import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const modules = Object.fromEntries(
	await Promise.all(
		[
			'audio-progress.js',
			'waveform.js',
			'waveform-cache.js',
			'annotations.js',
			'index.js',
			'define.js',
		].map(async (name) => [
			name,
			await readFile(new URL(`../../${name}`, import.meta.url), 'utf8'),
		]),
	),
);

function waveBytes() {
	const samples = 16000;
	const bytes = Buffer.alloc(44 + samples * 2);
	bytes.write('RIFF', 0);
	bytes.writeUInt32LE(bytes.length - 8, 4);
	bytes.write('WAVEfmt ', 8);
	bytes.writeUInt32LE(16, 16);
	bytes.writeUInt16LE(1, 20);
	bytes.writeUInt16LE(1, 22);
	bytes.writeUInt32LE(8000, 24);
	bytes.writeUInt32LE(16000, 28);
	bytes.writeUInt16LE(2, 32);
	bytes.writeUInt16LE(16, 34);
	bytes.write('data', 36);
	bytes.writeUInt32LE(samples * 2, 40);
	for (let index = 0; index < samples; index++)
		bytes.writeInt16LE(
			Math.round(
				Math.sin(index * 0.3) * (index < samples / 2 ? 6000 : 24000),
			),
			44 + index * 2,
		);
	return bytes;
}

async function serve(
	page,
	{ offscreen = false, remote = false, cacheControl = '' } = {},
) {
	const bytes = waveBytes();
	await page.addInitScript(() => {
		window.decoded = 0;
		window.failures = [];
		const decode = OfflineAudioContext.prototype.decodeAudioData;
		OfflineAudioContext.prototype.decodeAudioData = function (...args) {
			window.decoded++;
			return decode.apply(this, args);
		};
		document.addEventListener('audio-progress:error', (event) =>
			window.failures.push(event.detail.phase),
		);
	});
	await page.route('http://audio.test/**', async (route) => {
		const path = new URL(route.request().url()).pathname.slice(1);
		if (modules[path])
			return route.fulfill({
				contentType: 'text/javascript',
				body: modules[path],
			});
		if (path === 'track.wav')
			return route.fulfill({
				contentType: 'audio/wav',
				body: bytes,
				headers: { etag: '"track-v1"', 'cache-control': cacheControl },
			});
		return route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html>
			<html lang="en"><title>Waveform checks</title>
			<style>body{margin:8px}audio-progress{display:block;width:100%;max-width:600px;${offscreen ? 'margin-top:2000px;' : ''}}</style>
			<audio id="track" controls preload="metadata"></audio>
			<form><audio-progress for="track" start="0.5" end="1.5" ${remote ? '' : 'cache-key="song-1"'}>
				<label>Name <input name="name"></label>
			</audio-progress></form>
			<script type="module">
				const response = await fetch('/track.wav');
				const source = ${remote ? "'/track.wav'" : 'URL.createObjectURL(await response.blob())'};
				document.querySelector('audio').src = source;
				await import('/define.js');
			</script></html>`,
		});
	});
	await page.goto('http://audio.test/');
}

test('warns once while played and unplayed colors match without a playhead', async ({
	page,
}) => {
	const warnings = [];
	page.on('console', (message) => {
		if (message.type() === 'warning') warnings.push(message.text());
	});
	await serve(page);
	const waveform = page.locator('audio-progress');
	await expect(waveform.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	await waveform.evaluate((element) => {
		element.style.setProperty('--audio-progress-color', '#fff');
		element.style.setProperty('--audio-progress-played-color', 'white');
		element.refresh();
		element.refresh();
	});
	expect(warnings).toHaveLength(1);
	expect(warnings[0]).toContain('--audio-progress-played-color');
	await waveform.evaluate((element) => {
		element.playhead = true;
		element.refresh();
	});
	expect(warnings).toHaveLength(1);
	await waveform.evaluate((element) => {
		element.playhead = false;
		element.refresh();
	});
	expect(warnings).toHaveLength(2);
	await waveform.evaluate((element) => {
		element.style.setProperty('--audio-progress-played-color', '#f50');
		element.refresh();
	});
	expect(warnings).toHaveLength(2);
	await waveform.evaluate((element) => {
		element.style.setProperty(
			'--audio-progress-played-color',
			'rgb(255, 255, 255)',
		);
		element.refresh();
	});
	expect(warnings).toHaveLength(3);
	await page.emulateMedia({ forcedColors: 'active' });
	const forcedColors = await page.evaluate(
		() => matchMedia('(forced-colors: active)').matches,
	);
	await expect
		.poll(() => waveform.evaluate((element) => element._contrast.matches))
		.toBe(forcedColors);
	await waveform.evaluate((element) => element.refresh());
	expect(warnings).toHaveLength(3);
	await page.emulateMedia({ forcedColors: 'none' });
	await expect
		.poll(() => waveform.evaluate((element) => element._contrast.matches))
		.toBe(false);
	await waveform.evaluate((element) => element.refresh());
	expect(warnings).toHaveLength(forcedColors ? 4 : 3);
});

test('preserves authored content, focus, and pre-definition properties', async ({
	page,
}) => {
	await serve(page);
	const field = page.getByRole('textbox', { name: 'Name' });
	await field.fill('Keep this');
	await expect(page.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	await expect(field).toBeFocused();
	await page.locator('audio-progress').evaluate((element) => {
		element.remove();
		document.querySelector('form').append(element);
		element.label = 'Position';
	});
	await expect(field).toHaveValue('Keep this');
	await expect(
		page.getByRole('progressbar', { name: 'Position' }),
	).toHaveCount(1);
	expect(
		await page
			.locator('audio-progress')
			.evaluate((element) => element.shadowRoot),
	).toBeNull();
	expect(
		await page
			.locator('audio-progress')
			.evaluate((element) =>
				new FormData(element.closest('form')).get('name'),
			),
	).toBe('Keep this');
	await page.evaluate(async () => {
		const moduleURL = new URL('/index.js', location.href).href;
		const { AudioProgressElement } = await import(moduleURL);
		const element = document.createElement('late-audio-progress');
		element.htmlFor = 'track';
		element.start = 0.25;
		document.body.append(element);
		customElements.define(
			'late-audio-progress',
			class extends AudioProgressElement {},
		);
	});
	await expect(page.locator('late-audio-progress')).toHaveAttribute(
		'start',
		'0.25',
	);
	expect(
		await page
			.locator('late-audio-progress')
			.evaluate((element) => Object.hasOwn(element, 'start')),
	).toBe(false);
});

test('decodes once for multiple clips and reuses IndexedDB after reload', async ({
	page,
}) => {
	await serve(page);
	await expect(page.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	await page.evaluate(() => {
		const clip = document.createElement('audio-progress');
		clip.htmlFor = 'track';
		clip.cacheKey = 'song-1';
		clip.start = 1;
		document.body.append(clip);
	});
	await expect(page.locator('[data-ready]')).toHaveCount(2);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
	await page.reload();
	await expect(page.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	expect(await page.evaluate(() => window.decoded)).toBe(0);
	await page.evaluate(async () => {
		const moduleURL = new URL('/waveform-cache.js', location.href).href;
		const { clearWaveformCache } = await import(moduleURL);
		await clearWaveformCache('song-1');
	});
	await page.reload();
	await expect(page.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

test('tracks seeks and playback without changing media and crops without redecoding', async ({
	page,
}) => {
	await serve(page);
	await page.locator('audio-progress').evaluate((element) => {
		element.playhead = true;
	});
	await expect(page.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	const progress = page.getByRole('progressbar', {
		name: 'Playback position',
	});
	await expect(progress).toHaveAttribute('max', '1');
	await page.evaluate(() => {
		document.querySelector('audio').currentTime = 0.75;
	});
	await expect
		.poll(() => progress.evaluate((element) => element.value))
		.toBeCloseTo(0.25, 2);
	await page.evaluate(() => {
		const clip = document.querySelector('audio-progress');
		clip.start = 1;
		clip.end = 2;
	});
	await expect(page.locator('[data-audio-progress-playhead]')).toBeHidden();
	expect(
		await page.locator('audio').evaluate((audio) => audio.currentTime),
	).toBeCloseTo(0.75, 2);
	await page.evaluate(() => {
		document.querySelector('audio').currentTime = 1.25;
	});
	await expect(page.locator('[data-audio-progress-playhead]')).toBeVisible();
	await page.locator('audio').evaluate((audio) => audio.play());
	await expect
		.poll(() => progress.evaluate((element) => element.value))
		.toBeGreaterThan(0.25);
	await page.locator('audio').evaluate((audio) => audio.pause());
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

test('hides the previous playhead while replacement analysis is pending', async ({
	page,
}) => {
	await serve(page);
	await page.locator('audio-progress').evaluate((element) => {
		element.playhead = true;
	});
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await page.locator('audio').evaluate((audio) => {
		audio.currentTime = 1;
	});
	const playhead = page.locator('[data-audio-progress-playhead]');
	await expect(playhead).toBeVisible();
	await page.evaluate(() => {
		const decode = OfflineAudioContext.prototype.decodeAudioData;
		OfflineAudioContext.prototype.decodeAudioData = async function (
			...args
		) {
			await new Promise((resolve) => {
				window.releaseDecode = resolve;
			});
			return decode.apply(this, args);
		};
		document.querySelector('audio-progress').cacheKey = 'replacement-key';
	});
	await expect
		.poll(() => page.evaluate(() => typeof window.releaseDecode))
		.toBe('function');
	await expect(page.getByRole('progressbar')).toBeVisible();
	await expect(playhead).toBeHidden();
	await page.evaluate(() => window.releaseDecode());
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await expect(playhead).toBeVisible();
});

test('defers analysis until visible and preserves semantic progress while waiting', async ({
	page,
}) => {
	await serve(page, { offscreen: true });
	await expect(page.getByRole('progressbar')).toHaveAttribute('max', '1');
	expect(await page.evaluate(() => window.decoded)).toBe(0);
	await page.locator('audio-progress').scrollIntoViewIfNeeded();
	await expect(page.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

test('revalidates persisted remote data and expires inactive entries', async ({
	page,
}) => {
	await serve(page, { remote: true });
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	let heads = 0;
	await page.route('http://audio.test/track.wav', (route) => {
		if (route.request().method() === 'HEAD') heads++;
		return route.fulfill({
			contentType: 'audio/wav',
			body: waveBytes(),
			headers: { etag: '"track-v1"' },
		});
	});
	await page.reload();
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	expect(heads).toBe(1);
	expect(await page.evaluate(() => window.decoded)).toBe(0);
	await page.unroute('http://audio.test/track.wav');
	await page.route('http://audio.test/track.wav', (route) =>
		route.fulfill({
			contentType: 'audio/wav',
			body: waveBytes(),
			headers: { etag: '"track-v2"' },
		}),
	);
	await page.reload();
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
	await page.evaluate(async () => {
		await new Promise((resolve, reject) => {
			const request = indexedDB.open('audio-progress-waveforms', 1);
			request.onerror = () => reject(request.error);
			request.onsuccess = () => {
				const db = request.result;
				const tx = db.transaction('waveforms', 'readwrite');
				const cursor = tx.objectStore('waveforms').openCursor();
				cursor.onsuccess = () => {
					if (!cursor.result) return;
					cursor.result.update({ ...cursor.result.value, used: 0 });
					cursor.result.continue();
				};
				tx.oncomplete = () => {
					db.close();
					resolve();
				};
				tx.onerror = () => reject(tx.error);
			};
		});
	});
	await page.reload();
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

for (const [headStatus, cacheControl] of [
	[401, 'no-cache'],
	[403, 'must-revalidate'],
	[405, 'no-cache'],
	[null, 'must-revalidate'],
]) {
	test(`does not authorize persisted waveforms through failed HEAD (${headStatus ?? 'network'})`, async ({
		page,
	}) => {
		await serve(page, { remote: true, cacheControl });
		await expect(page.locator('[data-ready]')).toHaveCount(1);
		const methods = [];
		await page.route('http://audio.test/track.wav', (route) => {
			methods.push(route.request().method());
			if (route.request().method() === 'HEAD') {
				if (headStatus === null) return route.abort('failed');
				return route.fulfill({ status: headStatus, body: '' });
			}
			return route.fulfill({
				status: headStatus === 405 ? 200 : 403,
				contentType: 'audio/wav',
				body: headStatus === 405 ? waveBytes() : '',
				headers: { etag: '"account-b"' },
			});
		});
		const result = await page.evaluate(async () => {
			const moduleURL = new URL(
				'/waveform-cache.js?new-session',
				location.href,
			).href;
			const { loadWaveform } = await import(moduleURL);
			try {
				const { waveform } = await loadWaveform(
					new URL('/track.wav', location.href).href,
				);
				return { duration: waveform.duration };
			} catch (error) {
				return { error: error.message };
			}
		});
		expect(methods).toEqual(['HEAD', 'GET']);
		if (headStatus === 405) {
			// The 8 kHz fixture is resampled to 44.1 kHz during decoding.
			expect(result).toEqual({ duration: expect.closeTo(2, 3) });
			expect(await page.evaluate(() => window.decoded)).toBe(2);
		} else {
			expect(result).toEqual({ error: 'Audio fetch failed (403).' });
		}
	});
}

for (const status of [200, 403]) {
	test(`discards legacy waveform records before a fresh GET (${status})`, async ({
		page,
	}) => {
		await serve(page, { remote: true });
		await expect(page.locator('[data-ready]')).toHaveCount(1);
		await page.evaluate(async () => {
			await new Promise((resolve, reject) => {
				const request = indexedDB.open('audio-progress-waveforms', 1);
				request.onerror = () => reject(request.error);
				request.onsuccess = () => {
					const db = request.result;
					const tx = db.transaction('waveforms', 'readwrite');
					const source = new URL('/track.wav', location.href).href;
					tx.objectStore('waveforms').put({
						id: `same-origin:url:${source}`,
						identity: `url:${source}`,
						version: 2,
						duration: 2,
						peaks: new Float32Array([0.875]),
						used: Date.now(),
						etag: '"track-v1"',
						modified: null,
					});
					tx.oncomplete = () => {
						db.close();
						resolve();
					};
					tx.onerror = () => {
						db.close();
						reject(tx.error);
					};
					tx.onabort = () => {
						db.close();
						reject(tx.error);
					};
				};
			});
		});
		const methods = [];
		await page.route('http://audio.test/track.wav', (route) => {
			methods.push(route.request().method());
			return route.fulfill({
				status: route.request().method() === 'HEAD' ? 200 : status,
				contentType: 'audio/wav',
				body: status === 200 ? waveBytes() : '',
				headers: { etag: '"track-v1"' },
			});
		});
		const result = await page.evaluate(async () => {
			const moduleURL = new URL(
				'/waveform-cache.js?legacy-session',
				location.href,
			).href;
			const { loadWaveform } = await import(moduleURL);
			try {
				const { waveform } = await loadWaveform(
					new URL('/track.wav', location.href).href,
				);
				return {
					duration: waveform.duration,
					levels: [...waveform.levels],
				};
			} catch (error) {
				return { error: error.message };
			}
		});
		const stored = await page.evaluate(
			async () =>
				new Promise((resolve, reject) => {
					const request = indexedDB.open(
						'audio-progress-waveforms',
						1,
					);
					request.onerror = () => reject(request.error);
					request.onsuccess = () => {
						const db = request.result;
						const tx = db.transaction('waveforms', 'readonly');
						const source = new URL('/track.wav', location.href)
							.href;
						const record = tx
							.objectStore('waveforms')
							.get(`same-origin:url:${source}`);
						tx.oncomplete = () => {
							db.close();
							resolve(
								record.result
									? {
											version: record.result.version,
											levels: [...record.result.levels],
										}
									: null,
							);
						};
						tx.onerror = () => {
							db.close();
							reject(tx.error);
						};
						tx.onabort = () => {
							db.close();
							reject(tx.error);
						};
					};
				}),
		);
		expect(methods).toEqual(['GET']);
		if (status === 200) {
			expect(result.duration).toBeCloseTo(2, 3);
			expect(result.levels).not.toEqual([0.875]);
			expect(await page.evaluate(() => window.decoded)).toBe(2);
			expect(stored).toEqual({ version: 3, levels: result.levels });
		} else {
			expect(result).toEqual({ error: 'Audio fetch failed (403).' });
			expect(await page.evaluate(() => window.decoded)).toBe(1);
			expect(stored).toBeNull();
		}
	});
}

test('denied cache reuse preserves native controls, authored data, and retry', async ({
	page,
}) => {
	await serve(page, { remote: true });
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const field = page.getByRole('textbox', { name: 'Name' });
	await field.fill('Keep this');
	await page.route('http://audio.test/track.wav', (route) =>
		route.fulfill({ status: 403, body: '' }),
	);
	await page.evaluate(() => {
		const clip = document.createElement('audio-progress');
		clip.id = 'new-session';
		clip.htmlFor = 'track';
		clip.start = 0.5;
		clip.end = 1.5;
		document.body.append(clip);
	});
	const clip = page.locator('#new-session');
	await expect
		.poll(() => page.evaluate(() => window.failures))
		.toContain('waveform');
	await expect(clip.locator('canvas').first()).toBeHidden();
	await expect(
		clip.getByRole('progressbar', { name: 'Playback position' }),
	).toBeVisible();
	expect(
		await page.locator('audio').evaluate((audio) => audio.controls),
	).toBe(true);
	await expect(field).toHaveValue('Keep this');
	await expect(field).toBeFocused();
	await page.unroute('http://audio.test/track.wav');
	await clip.evaluate((element) => element.refresh());
	await expect(clip.locator('.audio-progress-view')).toHaveAttribute(
		'data-ready',
		'',
	);
	await expect(field).toHaveValue('Keep this');
	await expect(field).toBeFocused();
});

test('bounds reduced data for a ten-minute track and yields during analysis', async ({
	page,
}) => {
	await serve(page);
	const result = await page.evaluate(async () => {
		const moduleURL = new URL('/waveform.js', location.href).href;
		const { summarizeAudio } = await import(moduleURL);
		const context = new OfflineAudioContext(1, 1, 8000);
		const buffer = context.createBuffer(2, 600 * 8000, 8000);
		buffer.getChannelData(0).fill(0.5);
		buffer.getChannelData(1).fill(-0.75);
		let yielded = false;
		setTimeout(() => {
			yielded = true;
		}, 0);
		const result = await summarizeAudio(buffer);
		return {
			yielded,
			duration: result.duration,
			bytes: result.levels.byteLength,
			first: result.levels[0],
			last: result.levels.at(-1),
		};
	});
	expect(result.yielded).toBe(true);
	expect(result.duration).toBe(600);
	expect(result.bytes).toBe(480000);
	expect(result.first).toBeCloseTo(Math.sqrt((0.5 ** 2 + 0.75 ** 2) / 2));
	expect(result.last).toBeCloseTo(result.first);
});

test('draws distinct RMS levels despite frequent full-scale peaks', async ({
	page,
}) => {
	await serve(page);
	const waveform = page.locator('audio-progress');
	await expect(waveform.locator('[data-ready]')).toHaveCount(1);
	const heights = await waveform.evaluate(async (element) => {
		const moduleURL = new URL('/waveform.js', location.href).href;
		const { summarizeAudio } = await import(moduleURL);
		const audio = new OfflineAudioContext(1, 16000, 8000);
		const buffer = audio.createBuffer(1, 16000, 8000);
		const samples = buffer.getChannelData(0);
		for (let i = 0; i < samples.length; i++) {
			samples[i] =
				i % 400 < 40 || i % 40 === 0 ? 1 : i < 8000 ? 0.2 : 0.6;
		}
		element.style.width = '60px';
		element.style.setProperty('--audio-progress-color', '#000');
		element.style.setProperty('--audio-progress-background', '#fff');
		element._waveform = await summarizeAudio(buffer);
		element.refresh();
		const canvas = element.querySelector('canvas');
		const context = canvas.getContext('2d');
		const heightAt = (fraction) => {
			const x =
				Math.floor((canvas.width * fraction) / element._barStride) *
				element._barStride;
			const pixels = context.getImageData(x, 0, 1, canvas.height).data;
			let occupied = 0;
			for (let i = 0; i < pixels.length; i += 4) {
				if (pixels[i] < 128) occupied++;
			}
			return occupied / canvas.height;
		};
		return [heightAt(0.25), heightAt(0.75)];
	});
	expect(heights[0]).toBeGreaterThan(0.15);
	expect(heights[0]).toBeLessThan(0.48);
	expect(heights[1]).toBeGreaterThan(0.5);
	expect(heights[1]).toBeLessThan(0.8);
});

test('keeps progress and audio usable when analysis fails, and retries', async ({
	page,
}) => {
	await serve(page, { remote: true, offscreen: true });
	await expect(page.getByRole('progressbar')).toHaveAttribute('max', '1');
	await page.route('http://audio.test/track.wav', (route) =>
		route.fulfill({ contentType: 'audio/wav', body: 'invalid audio' }),
	);
	await page.locator('audio-progress').scrollIntoViewIfNeeded();
	await expect
		.poll(() => page.evaluate(() => window.failures))
		.toContain('waveform');
	await expect(page.getByRole('progressbar')).toBeVisible();
	await expect(page.locator('audio')).toHaveJSProperty('duration', 2);
	await page.unroute('http://audio.test/track.wav');
	await page
		.locator('audio-progress')
		.evaluate((element) => element.refresh());
	await expect(page.locator('[data-ready]')).toHaveCount(1);
});

test('reports unavailable storage while still rendering and sharing in memory', async ({
	page,
}) => {
	await page.addInitScript(() =>
		Object.defineProperty(window, 'indexedDB', { value: undefined }),
	);
	await serve(page);
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await expect
		.poll(() => page.evaluate(() => window.failures))
		.toContain('storage');
	await page.evaluate(() => {
		const clip = document.createElement('audio-progress');
		clip.htmlFor = 'track';
		clip.cacheKey = 'song-1';
		document.body.append(clip);
	});
	await expect(page.locator('[data-ready]')).toHaveCount(2);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

test('discards late results for a replaced source and disconnects without duplicate UI', async ({
	page,
}) => {
	await serve(page, { remote: true, offscreen: true });
	await expect(page.getByRole('progressbar')).toHaveAttribute('max', '1');
	let release;
	let requested = false;
	await page.route('http://audio.test/track.wav', async (route) => {
		requested = true;
		await new Promise((resolve) => {
			release = resolve;
		});
		await route.fulfill({ contentType: 'audio/wav', body: waveBytes() });
	});
	await page.locator('audio-progress').scrollIntoViewIfNeeded();
	await expect.poll(() => requested).toBe(true);
	await page.route('http://audio.test/replacement.wav', (route) =>
		route.fulfill({ contentType: 'audio/wav', body: waveBytes() }),
	);
	await page.evaluate(() => {
		const clip = document.querySelector('audio-progress');
		window.loads = 0;
		clip.addEventListener('audio-progress:load', () => window.loads++);
		document.querySelector('audio').src = '/replacement.wav';
		clip.remove();
		document.querySelector('form').append(clip);
	});
	release();
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	expect(await page.evaluate(() => window.loads)).toBe(1);
	await expect(page.getByRole('progressbar')).toHaveCount(1);
});

test('uses system colors for default marks and translucent highlights', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	for (const scheme of ['light', 'dark']) {
		const colors = await component.evaluate((element, colorScheme) => {
			element.style.colorScheme = colorScheme;
			element.addMark({ time: 1 });
			element.addHighlight({ start: 1.2, end: 1.5 });
			element.refresh();

			const probe = document.createElement('span');
			element.append(probe);
			const systemColor = (name) => {
				probe.style.color = name;
				return getComputedStyle(probe).color;
			};
			const expected = document.createElement('canvas').getContext('2d');
			expected.fillStyle = systemColor('Canvas');
			expected.fillRect(0, 0, 1, 1);
			expected.globalAlpha = 0.33;
			expected.fillStyle = systemColor('Mark');
			expected.fillRect(0, 0, 1, 1);
			const highlight = [...expected.getImageData(0, 0, 1, 1).data];
			expected.globalAlpha = 1;
			expected.fillStyle = systemColor('LinkText');
			expected.fillRect(0, 0, 1, 1);
			const mark = [...expected.getImageData(0, 0, 1, 1).data];
			probe.remove();
			const sample = (canvas, fraction) => [
				...canvas
					.getContext('2d')
					.getImageData(Math.floor(canvas.width * fraction), 0, 1, 1)
					.data,
			];
			return {
				mark,
				highlight,
				actualMark: sample(
					element.querySelector('[data-audio-progress-marks]'),
					0.501,
				),
				actualHighlight: sample(element.querySelector('canvas'), 0.95),
			};
		}, scheme);
		expect(colors.actualMark).toEqual(colors.mark);
		for (let channel = 0; channel < 4; channel++)
			expect(
				Math.abs(
					colors.actualHighlight[channel] - colors.highlight[channel],
				),
			).toBeLessThanOrEqual(1);
		await component.evaluate((element) => {
			element.removeAllMarks();
			element.removeHighlight();
		});
	}
});

test('preserves a message repaired synchronously by an error listener', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const errors = await component.evaluate((element) => {
		element.lang = 'es';
		element.setAttribute('marks', '[{"time":1,"label":"Verso"}]');
		let count = 0;
		element.addEventListener('audio-progress:error', (event) => {
			if (event.detail.phase !== 'configuration') return;
			count++;
			element.setAttribute(
				'mark-description-message',
				'Marca {label}: {time}',
			);
		});
		element.setAttribute('mark-description-message', '{unknown}');
		return count;
	});
	expect(errors).toBe(1);
	await expect(page.getByRole('progressbar')).toHaveAccessibleDescription(
		'Marks: Marca Verso: 1 segundo',
	);
});

test('draws marks and a trimmed highlight, and describes them', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const pixels = () =>
		component.evaluate((element) => {
			const sample = (selector, fraction) => {
				const canvas = element.querySelector(selector);
				const x = Math.min(
					canvas.width - 1,
					Math.floor(canvas.width * fraction),
				);
				return [
					...canvas.getContext('2d').getImageData(x, 0, 1, 1).data,
				].join();
			};
			return {
				before: sample('canvas', 0.1),
				highlight: sample('canvas', 0.95),
				mark: sample('[data-audio-progress-marks]', 0.501),
				outside: sample('[data-audio-progress-marks]', 0),
			};
		});
	await component.evaluate((element) => {
		element.addMark({ time: 0.2, color: 'rgb(255, 0, 0)' });
		element.addMark({
			time: 1,
			label: 'Verse',
			color: 'rgb(255, 0, 0)',
		});
		element.addHighlight({ start: 1.2, end: 1.8, color: 'rgb(0, 255, 0)' });
	});
	expect(await pixels()).toEqual({
		before: '255,255,255,255',
		highlight: '0,255,0,255',
		mark: '255,0,0,255',
		outside: '0,0,0,0',
	});
	await expect(page.getByRole('progressbar')).toHaveAccessibleDescription(
		'Marks: Untitled at 0.2 seconds; Verse at 1 second. Section highlighted from 1.2 seconds to 1.8 seconds',
	);
	await component.evaluate((element) => {
		element.removeAllMarks();
		element.removeHighlight();
	});
	expect(await pixels()).toMatchObject({
		highlight: '255,255,255,255',
		mark: '0,0,0,0',
	});
});

test('keeps forced-color highlight edges above played waveform bars', async ({
	page,
}) => {
	await page.emulateMedia({ forcedColors: 'active' });
	await serve(page);
	test.skip(
		!(await page.evaluate(
			() => matchMedia('(forced-colors: active)').matches,
		)),
		'The browser does not emulate forced colors.',
	);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const result = await component.evaluate((element) => {
		element.style.width = '600px';
		element.style.setProperty('--audio-progress-bar-width', '600px');
		element.style.setProperty('--audio-progress-bar-gap', '0px');
		element.addHighlight({ start: 0.75, end: 1.25 });
		element.addMark({ time: 1 });
		element.audio.currentTime = 1.5;
		element.audio.dispatchEvent(new Event('timeupdate'));
		element.refresh();
		const base = element.querySelector('canvas');
		const played = element.querySelector('[data-audio-progress-playhead]');
		const annotations = element.querySelector(
			'[data-audio-progress-marks]',
		);
		const pixels = (canvas, x, y) => [
			...canvas.getContext('2d').getImageData(x, y, 1, 1).data,
		];
		const y = Math.floor(base.height / 2);
		const left = Math.floor(base.width / 4);
		const right = Math.floor((base.width * 3) / 4) - 1;
		const probe = document.createElement('span');
		probe.style.color = 'Highlight';
		element.append(probe);
		const expected = document.createElement('canvas').getContext('2d');
		expected.fillStyle = getComputedStyle(probe).color;
		expected.fillRect(0, 0, 1, 1);
		const highlight = [...expected.getImageData(0, 0, 1, 1).data];
		probe.remove();
		return {
			highlight,
			left: pixels(annotations, left, y),
			right: pixels(annotations, right, y),
			mark: pixels(annotations, Math.floor(base.width / 2), y),
			played: pixels(played, left, y),
		};
	});
	expect(result.played[3]).toBe(255);
	expect(result.left).toEqual(result.highlight);
	expect(result.right).toEqual(result.highlight);
	expect(result.mark).toEqual(result.highlight);

	const screenshot = await component
		.locator('.audio-progress-view')
		.screenshot();
	const rendered = await page.evaluate(async (data) => {
		const image = new Image();
		image.src = `data:image/png;base64,${data}`;
		await image.decode();
		const canvas = document.createElement('canvas');
		canvas.width = image.width;
		canvas.height = image.height;
		const context = canvas.getContext('2d');
		context.drawImage(image, 0, 0);
		const pixel = (x) => [
			...context.getImageData(x, Math.floor(canvas.height / 2), 1, 1)
				.data,
		];
		const left = Math.floor(canvas.width / 4);
		const right = Math.floor((canvas.width * 3) / 4) - 1;
		return {
			left: pixel(left),
			beforeLeft: pixel(left - 4),
			right: pixel(right),
			afterRight: pixel(right + 4),
		};
	}, screenshot.toString('base64'));
	expect(rendered.left).not.toEqual(rendered.beforeLeft);
	expect(rendered.right).not.toEqual(rendered.afterRight);

	await page.emulateMedia({ forcedColors: 'none' });
	await expect
		.poll(() =>
			component.evaluate((element) => {
				const canvas = element.querySelector(
					'[data-audio-progress-marks]',
				);
				const context = canvas.getContext('2d');
				return {
					edge: context.getImageData(
						Math.floor(canvas.width / 4),
						0,
						1,
						1,
					).data[3],
					mark: context.getImageData(
						Math.floor(canvas.width / 2),
						0,
						1,
						1,
					).data[3],
				};
			}),
		)
		.toEqual({ edge: 0, mark: 255 });
});

test('keeps the playhead above marks and outlines the highlight in forced colors', async ({
	page,
}) => {
	await page.emulateMedia({ forcedColors: 'active' });
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const result = await component.evaluate((element) => {
		element.playhead = true;
		element.refresh();
		element.addHighlight({ start: 0.75, end: 1.25, color: 'red' });
		const canvas = element.querySelector('canvas');
		const sample = (fraction) =>
			[
				...canvas
					.getContext('2d')
					.getImageData(Math.floor(canvas.width * fraction), 0, 1, 1)
					.data,
			].join();
		return {
			forced: matchMedia('(forced-colors: active)').matches,
			background: sample(0.1),
			edge: [
				...element
					.querySelector('[data-audio-progress-marks]')
					.getContext('2d')
					.getImageData(Math.floor(canvas.width * 0.251), 0, 1, 1)
					.data,
			].join(),
			inside: sample(0.5),
			layer: getComputedStyle(
				element.querySelector('[data-audio-progress-playhead]'),
			).zIndex,
		};
	});
	expect(result.layer).toBe('1');
	if (result.forced) {
		expect(result.inside).toBe(result.background);
		expect(result.edge).not.toBe('0,0,0,0');
	}
});

test('keeps the system playhead color distinct in forced colors', async ({
	page,
}) => {
	await page.emulateMedia({ forcedColors: 'active' });
	await serve(page);
	await page.locator('audio-progress').evaluate((element) => {
		element.playhead = true;
	});
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await page.locator('audio').evaluate((audio) => {
		audio.currentTime = 1;
	});
	await expect(page.getByRole('progressbar')).toHaveJSProperty('value', 0.5);
	const colors = await page.locator('audio-progress').evaluate((element) => {
		const probe = document.createElement('span');
		probe.style.cssText = 'forced-color-adjust:none;color:LinkText';
		element.append(probe);
		const expected = document.createElement('canvas').getContext('2d');
		expected.fillStyle = getComputedStyle(probe).color;
		expected.fillRect(0, 0, 1, 1);
		const head = element.querySelector('[data-audio-progress-playhead]');
		const actual = [
			...head
				.getContext('2d')
				.getImageData(Math.floor(head.width / 2), 0, 1, 1).data,
		];
		const link = [...expected.getImageData(0, 0, 1, 1).data];
		probe.remove();
		return { actual, link };
	});
	expect(colors.actual).toEqual(colors.link);
});

test('colors whole bars at their midpoint, including a partial final bar', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const cases = await component.evaluate((element) => {
		element.style.width = '95px';
		element.style.setProperty('--audio-progress-bar-width', '8px');
		element.style.setProperty('--audio-progress-bar-gap', '2px');
		element.refresh();
		const overlay = element.querySelectorAll('canvas')[1];
		const results = [];
		for (const direction of ['ltr', 'rtl']) {
			element.dir = direction;
			for (const position of [0, 3, 4.1, 9, 10, 14.1, 92, 93, 95]) {
				element.audio.currentTime = 0.5 + position / 95;
				element.audio.dispatchEvent(new Event('timeupdate'));
				const right = Number.parseFloat(
					overlay.style.clipPath.split(' ')[1],
				);
				results.push({
					direction,
					position,
					revealed: 95 * (1 - right / 100),
					progress: element.querySelector('progress').value,
				});
			}
		}
		return results;
	});
	const expected = [0, 0, 10, 10, 10, 20, 90, 95, 95];
	for (const [index, result] of cases.entries()) {
		expect(result.revealed).toBeCloseTo(
			expected[index % expected.length],
			3,
		);
		expect(result.progress).toBeCloseTo(result.position / 95, 3);
	}
});

test('draws separated bars and switches between played color and a configurable playhead', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await component.evaluate((element) => {
		element.style.setProperty('--audio-progress-bar-width', '4px');
		element.style.setProperty('--audio-progress-bar-gap', '4px');
		element.style.setProperty('--audio-progress-color', 'rgb(20, 40, 60)');
		element.style.setProperty(
			'--audio-progress-played-color',
			'rgb(0, 100, 200)',
		);
		element.style.setProperty(
			'--audio-progress-background',
			'rgb(240, 240, 240)',
		);
		element.style.setProperty('--audio-progress-playhead-width', '6px');
		element.audio.currentTime = 1;
		element.refresh();
	});
	await expect(page.getByRole('progressbar')).toHaveJSProperty('value', 0.5);
	const colors = await component.evaluate((element) => {
		const canvases = element.querySelectorAll('canvas');
		const ratio = devicePixelRatio;
		const sample = (canvas, x) => [
			...canvas
				.getContext('2d')
				.getImageData(
					Math.floor(x * ratio),
					Math.floor(canvas.height / 2),
					1,
					1,
				).data,
		];
		return {
			bar: sample(canvases[0], 1),
			gap: sample(canvases[0], 5),
			played: sample(canvases[1], 1),
			clip: getComputedStyle(canvases[1]).clipPath,
		};
	});
	expect(colors.bar).toEqual([20, 40, 60, 255]);
	expect(colors.gap).toEqual([240, 240, 240, 255]);
	expect(colors.played).toEqual([0, 100, 200, 255]);
	expect(
		Math.abs(Number.parseFloat(colors.clip.split(' ')[1]) - 50),
	).toBeLessThan(1);
	await component.evaluate((element) => {
		element.audio.currentTime = 0.25;
	});
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					element.querySelectorAll('canvas')[1].style.clipPath,
			),
		)
		.toContain('100%');
	await component.evaluate((element) => {
		element.audio.currentTime = 1.75;
	});
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					element.querySelectorAll('canvas')[1].style.clipPath,
			),
		)
		.toBe('inset(0px 0% 0px 0px)');
	await component.evaluate((element) => {
		element.audio.currentTime = 1;
		element.playhead = true;
	});
	await expect(component).toHaveAttribute('playhead', '');
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					getComputedStyle(element.querySelectorAll('canvas')[1])
						.clipPath,
			),
		)
		.toBe('none');
	const line = await component.evaluate((element) => {
		const canvas = element.querySelectorAll('canvas')[1];
		const context = canvas.getContext('2d');
		const y = Math.floor(canvas.height / 2);
		let count = 0;
		for (let x = 0; x < canvas.width; x++)
			if (context.getImageData(x, y, 1, 1).data[3]) count++;
		return count / devicePixelRatio;
	});
	expect(line).toBeCloseTo(6, 0);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

test('exposes visible native progress when the audio cannot show the same position', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	const progress = page.getByRole('progressbar');
	const visuallyShown = () =>
		progress.evaluate(
			(element) => element.getBoundingClientRect().width > 10,
		);
	await expect.poll(visuallyShown).toBe(true);
	await component.evaluate((element) => {
		element.start = 0;
		element.end = null;
	});
	await expect.poll(visuallyShown).toBe(false);
	await page.locator('audio').evaluate((audio) => {
		audio.controls = false;
	});
	await expect.poll(visuallyShown).toBe(true);
	await component.evaluate((element) => {
		element.playhead = true;
	});
	await expect.poll(visuallyShown).toBe(false);
});

test('keeps native progress visible in forced colors when using played color', async ({
	page,
}) => {
	await page.emulateMedia({ forcedColors: 'active' });
	await serve(page);
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	expect(
		await page
			.getByRole('progressbar')
			.evaluate((element) => element.getBoundingClientRect().width),
	).toBeGreaterThan(10);
});

test('reports invalid bar dimensions and recovers after correction', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await component.evaluate((element) => {
		element.style.setProperty('--audio-progress-bar-gap', 'auto');
		element.refresh();
	});
	await expect(page.locator('[data-ready]')).toHaveCount(0);
	await expect(page.getByRole('progressbar')).toBeVisible();
	await expect
		.poll(() => page.evaluate(() => window.failures))
		.toContain('render');
	await component.evaluate((element) => {
		element.style.setProperty('--audio-progress-bar-gap', '0');
		element.refresh();
	});
	await expect(page.locator('[data-ready]')).toHaveCount(1);
});

test('aligns and rounds bars with flat anchored edges, without redecoding', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await component.evaluate((element) => {
		element.style.setProperty('--audio-progress-bar-width', '12px');
		element.style.setProperty('--audio-progress-bar-gap', '4px');
		element.style.setProperty('--audio-progress-bar-radius', '6px');
		element.refresh();
	});
	const shape = () =>
		component.evaluate((element) => {
			const canvas = element.querySelectorAll('canvas')[1];
			const context = canvas.getContext('2d');
			const alpha = (x, y) => context.getImageData(x, y, 1, 1).data[3];
			const middle = Math.floor(6 * devicePixelRatio);
			const occupied = [];
			for (let y = 0; y < canvas.height; y++)
				if (alpha(middle, y) > 200) occupied.push(y);
			const first = occupied[0];
			const last = occupied.at(-1);
			return {
				first,
				last,
				height: canvas.height,
				firstCorner: alpha(0, first),
				lastCorner: alpha(0, last),
			};
		});
	const middle = await shape();
	expect(middle.first).toBeGreaterThan(0);
	expect(middle.last).toBeLessThan(middle.height - 1);
	expect(middle.firstCorner).toBeLessThan(128);
	expect(middle.lastCorner).toBeLessThan(128);
	await component.evaluate((element) => {
		element.alignment = 'top';
	});
	await expect(component).toHaveAttribute('alignment', 'top');
	await expect.poll(async () => (await shape()).first).toBe(0);
	const top = await shape();
	expect(top.firstCorner).toBeGreaterThan(200);
	expect(top.lastCorner).toBeLessThan(128);
	await component.evaluate((element) => {
		element.alignment = 'bottom';
	});
	await expect
		.poll(async () => {
			const result = await shape();
			return result.last === result.height - 1;
		})
		.toBe(true);
	const bottom = await shape();
	expect(bottom.firstCorner).toBeLessThan(128);
	expect(bottom.lastCorner).toBeGreaterThan(200);
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

test('resizes the waveform with CSS and reports invalid radius', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await component.evaluate((element) => {
		element.style.width = '320px';
		element.style.setProperty('--audio-progress-height', '64px');
	});
	await expect
		.poll(() =>
			component
				.locator('canvas')
				.first()
				.evaluate((canvas) => {
					const { width, height } = canvas.getBoundingClientRect();
					return [width, height];
				}),
		)
		.toEqual([320, 64]);
	await component.evaluate((element) => {
		element.style.setProperty('--audio-progress-bar-radius', '-2px');
		element.refresh();
	});
	await expect(page.locator('[data-ready]')).toHaveCount(0);
	await expect(page.getByRole('progressbar')).toBeVisible();
	await expect
		.poll(() => page.evaluate(() => window.failures))
		.toContain('render');
	await component.evaluate((element) => {
		element.style.setProperty('--audio-progress-bar-radius', '4px');
		element.refresh();
	});
	await expect(page.locator('[data-ready]')).toHaveCount(1);
});

test('mirrors waveform and playhead with inherited direction and live changes', async ({
	page,
}) => {
	await serve(page);
	const component = page.locator('audio-progress');
	await expect(page.locator('[data-ready]')).toHaveCount(1);
	await component.evaluate((element) => {
		element.closest('form').dir = 'rtl';
		element.audio.currentTime = 0.75;
	});
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					getComputedStyle(element.querySelector('canvas')).transform,
			),
		)
		.toBe('matrix(-1, 0, 0, 1, 0, 0)');
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					getComputedStyle(element.querySelectorAll('canvas')[1])
						.transform,
			),
		)
		.toBe('matrix(-1, 0, 0, 1, 0, 0)');
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					element.querySelectorAll('canvas')[1].style.clipPath,
			),
		)
		.toBe('inset(0px 75% 0px 0px)');
	expect(
		await component.evaluate(
			(element) =>
				getComputedStyle(element.querySelector('progress')).direction,
		),
	).toBe('rtl');
	await component.evaluate((element) => {
		element.playhead = true;
	});
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					getComputedStyle(element.querySelectorAll('canvas')[1])
						.transform,
			),
		)
		.toBe('matrix(-1, 0, 0, 1, 0, 0)');
	await component.evaluate((element) => {
		element.closest('form').dir = 'ltr';
	});
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					getComputedStyle(element.querySelector('canvas')).transform,
			),
		)
		.toBe('none');
	await component.evaluate((element) => {
		element.closest('form').style.direction = 'rtl';
	});
	await expect
		.poll(() =>
			component.evaluate(
				(element) =>
					getComputedStyle(element.querySelector('canvas')).transform,
			),
		)
		.toBe('matrix(-1, 0, 0, 1, 0, 0)');
	await component.evaluate((element) => {
		const second = document.createElement('audio-progress');
		second.htmlFor = 'track';
		second.cacheKey = 'song-1';
		second.dir = 'ltr';
		element.closest('form').append(second);
	});
	const second = page.locator('audio-progress').nth(1);
	await expect(second.locator('[data-ready]')).toHaveCount(1);
	expect(
		await second
			.locator('canvas')
			.first()
			.evaluate((canvas) => getComputedStyle(canvas).transform),
	).toBe('none');
	expect(await page.evaluate(() => window.decoded)).toBe(1);
});

for (const scheme of ['light', 'dark']) {
	test(`default played and unplayed bars remain distinguishable in ${scheme}`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await serve(page);
		await expect(page.locator('[data-ready]')).toHaveCount(1);
		const colors = await page
			.locator('audio-progress')
			.evaluate((element) => {
				const canvases = element.querySelectorAll('canvas');
				const pixel = (canvas, y) =>
					[
						...canvas.getContext('2d').getImageData(0, y, 1, 1)
							.data,
					].slice(0, 3);
				return [
					pixel(canvases[0], Math.floor(canvases[0].height / 2)),
					pixel(canvases[1], Math.floor(canvases[1].height / 2)),
					pixel(canvases[0], 0),
				];
			});
		const luminance = (color) =>
			color
				.map((value) => {
					const channel = value / 255;
					return channel <= 0.04045
						? channel / 12.92
						: ((channel + 0.055) / 1.055) ** 2.4;
				})
				.reduce(
					(total, value, index) =>
						total + value * [0.2126, 0.7152, 0.0722][index],
					0,
				);
		const values = colors.map(luminance);
		for (const [first, second] of [
			[0, 1],
			[0, 2],
			[1, 2],
		]) {
			const [a, b] = [values[first], values[second]].sort(
				(left, right) => left - right,
			);
			expect((b + 0.05) / (a + 0.05)).toBeGreaterThanOrEqual(3);
		}
	});

	test(`draws system colors and custom properties with reflow in ${scheme} mode`, async ({
		page,
	}) => {
		await page.emulateMedia({
			colorScheme: scheme,
			reducedMotion: 'reduce',
		});
		await page.setViewportSize({ width: 320, height: 640 });
		await serve(page);
		await expect(page.locator('[data-ready]')).toHaveCount(1);
		await page.locator('audio-progress').evaluate((element) => {
			element.style.setProperty(
				'--audio-progress-color',
				'rgb(20, 40, 60)',
			);
			element.style.setProperty(
				'--audio-progress-background',
				'rgb(240, 240, 240)',
			);
			element.style.setProperty(
				'--audio-progress-playhead-color',
				'rgb(80, 20, 120)',
			);
			element.refresh();
		});
		const pixels = await page
			.locator('audio-progress')
			.evaluate((element) => {
				const canvas = element.querySelector('canvas');
				const context = canvas.getContext('2d');
				const pixel = (x, y) => [
					...context.getImageData(x, y, 1, 1).data,
				];
				return {
					background: pixel(0, 0),
					waveform: pixel(0, Math.floor(canvas.height / 2)),
					overflow: document.documentElement.scrollWidth > innerWidth,
				};
			});
		expect(pixels.background).toEqual([240, 240, 240, 255]);
		expect(pixels.waveform).toEqual([20, 40, 60, 255]);
		expect(pixels.overflow).toBe(false);
		await expect(
			page.getByRole('progressbar', { name: 'Playback position' }),
		).toHaveCount(1);
		expect(await page.locator('audio-progress [tabindex]').count()).toBe(0);
	});
}

test('native audio remains available without JavaScript', async ({
	browser,
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	try {
		const page = await context.newPage();
		await page.setContent(
			'<audio controls src="track.wav"></audio><audio-progress for="track"><p>Use the audio player to listen.</p></audio-progress>',
		);
		await expect(page.locator('audio')).toBeVisible();
		await expect(
			page.getByText('Use the audio player to listen.'),
		).toBeVisible();
	} finally {
		await context.close();
	}
});
