const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function summarizeAudio(
	buffer,
	{ binsPerSecond = 200, batchSize = 100, yieldTask = yieldToBrowser } = {},
) {
	if (
		!(buffer.duration > 0) ||
		!Number.isFinite(buffer.duration) ||
		!buffer.length
	) {
		throw new Error('Audio has no finite, nonempty waveform.');
	}
	const count = Math.min(
		buffer.length,
		Math.ceil(buffer.duration * binsPerSecond),
	);
	const levels = new Float32Array(count);
	const channels = Array.from(
		{ length: buffer.numberOfChannels },
		(_, index) => buffer.getChannelData(index),
	);
	for (let bin = 0; bin < count; bin++) {
		const start = Math.floor((bin * buffer.length) / count);
		const end = Math.floor(((bin + 1) * buffer.length) / count);
		let sumSquares = 0;
		for (const channel of channels) {
			for (let index = start; index < end; index++) {
				sumSquares += channel[index] ** 2;
			}
		}
		levels[bin] = Math.min(
			1,
			Math.sqrt(sumSquares / ((end - start) * channels.length)),
		);
		if ((bin + 1) % batchSize === 0) await yieldTask();
	}
	return { duration: buffer.duration, levels };
}

export async function decodeWaveform(bytes) {
	if (!globalThis.OfflineAudioContext)
		throw new Error('Offline audio decoding is unavailable.');
	const context = new OfflineAudioContext(1, 1, 44100);
	return summarizeAudio(await context.decodeAudioData(bytes));
}
