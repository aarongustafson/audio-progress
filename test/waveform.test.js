import { describe, it, expect, vi, afterEach } from 'vitest';
import { summarizeAudio } from '../waveform.js';
import { loadWaveform, clearWaveformCache } from '../waveform-cache.js';

afterEach(() => vi.unstubAllGlobals());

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

	it('combines absolute channel peaks without phase cancellation and yields in batches', async () => {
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
		expect([...waveform.peaks]).toEqual([1, 0.5]);
		expect(waveform.duration).toBe(2);
		expect(yieldTask).toHaveBeenCalled();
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
