import { AudioProgressElement } from './audio-progress.js';

export function defineAudioProgress(tagName = 'audio-progress') {
	const hasWindow = typeof window !== 'undefined';
	const registry = hasWindow ? window.customElements : undefined;

	if (!registry || typeof registry.define !== 'function') {
		return false;
	}

	if (!registry.get(tagName)) {
		registry.define(tagName, AudioProgressElement);
	}

	return true;
}

defineAudioProgress();
