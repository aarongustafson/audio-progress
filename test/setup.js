import { beforeAll } from 'vitest';
import { AudioProgressElement } from '../audio-progress.js';

const elementName = 'audio-progress'.toLowerCase();

// Define the custom element before tests run
beforeAll(() => {
	if (!customElements.get(elementName)) {
		customElements.define(elementName, AudioProgressElement);
	}

	// Make the class available globally for testing static methods
	globalThis.AudioProgressElement = AudioProgressElement;
});
