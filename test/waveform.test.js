import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { summarizeAudio } from '../waveform.js';
import { loadWaveform, clearWaveformCache } from '../waveform-cache.js';

afterEach(() => vi.unstubAllGlobals());

describe('cache privacy', () => {
	let decode;
	let fetch;
	beforeEach(async () => {
		vi.stubGlobal('indexedDB', undefined);
		await clearWaveformCache();
		decode = vi.fn().mockResolvedValue({
			duration: 1,
			sampleRate: 2,
			length: 2,
			numberOfChannels: 1,
			getChannelData: () => new Float32Array([0.25, -0.5]),
		});
		vi.stubGlobal(
			'OfflineAudioContext',
			class {
				decodeAudioData = decode;
			},
		);
		fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);
	});

	it.each(['blob:private', 'https://audio.test/private.wav'])(
		'does not retain no-store waveforms in memory for %s',
		async (source) => {
			fetch.mockImplementation(
				async () =>
					new Response(new Uint8Array([1]), {
						headers: { 'cache-control': 'no-store' },
					}),
			);
			await loadWaveform(source);
			await loadWaveform(source);
			expect(fetch).toHaveBeenCalledTimes(2);
			expect(decode).toHaveBeenCalledTimes(2);
		},
	);

	it.each([401, 403])(
		'does not reuse memory after an authorization denial (%s)',
		async (status) => {
			fetch
				.mockResolvedValueOnce(
					new Response(new Uint8Array([1]), {
						headers: { etag: '"account-a"' },
					}),
				)
				.mockImplementation(async () => new Response(null, { status }));
			await loadWaveform('https://audio.test/private.wav');
			await expect(
				loadWaveform('https://audio.test/private.wav'),
			).rejects.toThrow(`Audio fetch failed (${status})`);
			expect(
				fetch.mock.calls.map(([, options]) => options.method || 'GET'),
			).toEqual(['GET', 'HEAD', 'GET']);
		},
	);

	it('does not share pending remote work across callers without authorization', async () => {
		fetch
			.mockResolvedValueOnce(
				new Response(new Uint8Array([1]), {
					headers: { 'cache-control': 'no-store' },
				}),
			)
			.mockResolvedValueOnce(new Response(null, { status: 403 }));
		const results = await Promise.allSettled([
			loadWaveform('https://audio.test/private.wav'),
			loadWaveform('https://audio.test/private.wav'),
		]);
		expect(results.map((result) => result.status)).toEqual([
			'fulfilled',
			'rejected',
		]);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('reuses remote decoding only after matching authorized validators', async () => {
		fetch.mockImplementation(
			async () =>
				new Response(new Uint8Array([1]), {
					headers: { etag: '"public-v1"' },
				}),
		);
		await loadWaveform('https://audio.test/public.wav');
		await loadWaveform('https://audio.test/public.wav');
		expect(
			fetch.mock.calls.map(([, options]) => options.method || 'GET'),
		).toEqual(['GET', 'HEAD']);
		expect(decode).toHaveBeenCalledOnce();
	});

	it('downloads again when a successful HEAD provides no validators', async () => {
		fetch.mockImplementation(async () => new Response(new Uint8Array([1])));
		await loadWaveform('https://audio.test/unversioned.wav');
		await loadWaveform('https://audio.test/unversioned.wav');
		expect(
			fetch.mock.calls.map(([, options]) => options.method || 'GET'),
		).toEqual(['GET', 'HEAD', 'GET']);
		expect(decode).toHaveBeenCalledTimes(2);
	});
});

describe('waveform analysis', () => {
	it('clears only the requested identity, even when another key has the same suffix', async () => {
		const buffer = {
			duration: 1,
			sampleRate: 1,
			length: 1,
			numberOfChannels: 1,
			getChannelData: () => new Float32Array([1]),
		};
		const decode = vi.fn().mockResolvedValue(buffer);
		vi.stubGlobal(
			'OfflineAudioContext',
			class {
				decodeAudioData = decode;
			},
		);
		vi.stubGlobal('indexedDB', undefined);
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockImplementation(() =>
					Promise.resolve(new Response(new Uint8Array([1]))),
				),
		);
		await loadWaveform('blob:one', { cacheKey: 'prefix:key:target' });
		await loadWaveform('blob:two', { cacheKey: 'target' });
		await clearWaveformCache('target');
		await loadWaveform('blob:one', { cacheKey: 'prefix:key:target' });
		expect(decode).toHaveBeenCalledTimes(2);
		await loadWaveform('blob:two', { cacheKey: 'target' });
		expect(decode).toHaveBeenCalledTimes(3);
	});

	it('summarizes RMS levels across channels without phase cancellation and yields in batches', async () => {
		const yieldTask = vi.fn().mockResolvedValue();
		const waveform = await summarizeAudio(
			{
				duration: 2,
				sampleRate: 4,
				length: 8,
				numberOfChannels: 2,
				getChannelData: (channel) =>
					new Float32Array(
						channel
							? [-1, 0, 0, 0, 0, 0, 0, 0]
							: [1, 0, 0, 0, 0.5, 0, 0, 0],
					),
			},
			{ binsPerSecond: 1, batchSize: 1, yieldTask },
		);
		expect(waveform.levels[0]).toBeCloseTo(0.5);
		expect(waveform.levels[1]).toBeCloseTo(Math.sqrt(0.25 / 8));
		expect(waveform.duration).toBe(2);
		expect(yieldTask).toHaveBeenCalled();
	});

	it('preserves silence and short buffers without introducing empty bins', async () => {
		const waveform = await summarizeAudio({
			duration: 1,
			length: 2,
			numberOfChannels: 1,
			getChannelData: () => new Float32Array([0, -0.5]),
		});
		expect([...waveform.levels]).toEqual([0, 0.5]);
	});

	it('shares in-flight decoding and retries failed analyses', async () => {
		const decode = vi.fn().mockResolvedValue({
			duration: 1,
			sampleRate: 2,
			length: 2,
			numberOfChannels: 1,
			getChannelData: () => new Float32Array([0.25, -0.5]),
		});
		vi.stubGlobal(
			'OfflineAudioContext',
			class {
				decodeAudioData = decode;
			},
		);
		vi.stubGlobal('indexedDB', undefined);
		const fetch = vi
			.fn()
			.mockImplementation(() =>
				Promise.resolve(new Response(new Uint8Array([1]))),
			);
		vi.stubGlobal('fetch', fetch);
		const [first, second] = await Promise.all([
			loadWaveform('blob:shared'),
			loadWaveform('blob:shared'),
		]);
		expect(first.waveform).toBe(second.waveform);
		expect(decode).toHaveBeenCalledOnce();
		expect(fetch).toHaveBeenCalledOnce();
		decode.mockRejectedValueOnce(new Error('Decode failed'));
		await expect(loadWaveform('blob:bad')).rejects.toThrow('Decode failed');
		await expect(loadWaveform('blob:bad')).resolves.toHaveProperty(
			'waveform',
		);
	});

	it('clears shared memory without allowing in-flight work to repopulate it', async () => {
		let resolve;
		const buffer = {
			duration: 1,
			sampleRate: 1,
			length: 1,
			numberOfChannels: 1,
			getChannelData: () => new Float32Array([1]),
		};
		const decode = vi
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise((done) => {
						resolve = done;
					}),
			)
			.mockResolvedValue(buffer);
		vi.stubGlobal(
			'OfflineAudioContext',
			class {
				decodeAudioData = decode;
			},
		);
		vi.stubGlobal('indexedDB', undefined);
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockImplementation(() =>
					Promise.resolve(new Response(new Uint8Array([1]))),
				),
		);
		const pending = loadWaveform('blob:cleared');
		await vi.waitFor(() => expect(resolve).toBeTypeOf('function'));
		await clearWaveformCache();
		resolve(buffer);
		await pending;
		await loadWaveform('blob:cleared');
		expect(decode).toHaveBeenCalledTimes(2);
	});
});
