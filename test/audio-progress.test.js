import { describe, it, expect, afterEach, vi } from 'vitest';
import { AudioProgressElement } from '../audio-progress.js';

afterEach(() => {
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

function fixture(attributes = {}) {
	const audio = document.createElement('audio');
	audio.id = 'track';
	Object.defineProperty(audio, 'duration', {
		configurable: true,
		value: 100,
	});
	audio.currentTime = 30;
	const element = document.createElement('audio-progress');
	element.htmlFor = 'track';
	for (const [name, value] of Object.entries(attributes))
		element.setAttribute(name, value);
	document.body.append(audio, element);
	return { audio, element };
}

describe('audio playback progress', () => {
	it('reflects alignment, reports invalid values, and upgrades assigned properties', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { element } = fixture();
		expect(element.alignment).toBe('middle');
		element.alignment = 'top';
		await Promise.resolve();
		expect(element.getAttribute('alignment')).toBe('top');
		element.alignment = 'diagonal';
		await Promise.resolve();
		expect(error).toHaveBeenCalled();
		expect(element.querySelector('progress').hasAttribute('value')).toBe(
			false,
		);
		element.alignment = null;
		await Promise.resolve();
		expect(element.alignment).toBe('middle');
		expect(element.querySelector('progress').value).toBe(30);
		const late = document.createElement('late-progress-alignment');
		late.alignment = 'bottom';
		customElements.define(
			'late-progress-alignment',
			class extends AudioProgressElement {},
		);
		document.body.append(late);
		expect(Object.hasOwn(late, 'alignment')).toBe(false);
		expect(late.getAttribute('alignment')).toBe('bottom');
	});

	it('reflects and upgrades the playhead boolean option', async () => {
		const { element } = fixture();
		expect(element.playhead).toBe(false);
		element.playhead = true;
		await Promise.resolve();
		expect(element.hasAttribute('playhead')).toBe(true);
		element.setAttribute('playhead', 'false');
		expect(element.playhead).toBe(true);
		element.playhead = false;
		expect(element.hasAttribute('playhead')).toBe(false);
		const late = document.createElement('late-progress-playhead');
		late.playhead = true;
		customElements.define(
			'late-progress-playhead',
			class extends AudioProgressElement {},
		);
		document.body.append(late);
		expect(Object.hasOwn(late, 'playhead')).toBe(false);
		expect(late.hasAttribute('playhead')).toBe(true);
	});

	it('requires an authored for reference even when an audio ID is null', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const audio = document.createElement('audio');
		audio.id = 'null';
		const element = document.createElement('audio-progress');
		document.body.append(audio, element);
		expect(element.audio).toBeNull();
		expect(error).toHaveBeenCalled();
		element.htmlFor = 'null';
		element.refresh();
		expect(element.audio).toBe(audio);
	});

	it('reflects a live selected range without changing playback', async () => {
		const { audio, element } = fixture({ start: '20', end: '60' });
		const indicator = element.querySelector('progress');
		expect(indicator.getAttribute('aria-label')).toBe('Playback position');
		expect(indicator.max).toBe(40);
		expect(indicator.value).toBe(10);
		element.start = 25;
		element.end = 75;
		element.label = 'Posición';
		await Promise.resolve();
		expect(indicator.max).toBe(50);
		expect(indicator.value).toBe(5);
		expect(indicator.getAttribute('aria-label')).toBe('Posición');
		expect(audio.currentTime).toBe(30);
		expect(element.querySelector('input')).toBeNull();
	});

	it('clamps semantic progress outside the clip and hides the playhead', () => {
		const { audio, element } = fixture({
			start: '40',
			end: '60',
			playhead: '',
		});
		const indicator = element.querySelector('progress');
		const playhead = element.querySelector(
			'[data-audio-progress-playhead]',
		);
		expect(indicator.value).toBe(0);
		expect(playhead.hidden).toBe(true);
		audio.currentTime = 50;
		audio.dispatchEvent(new Event('timeupdate'));
		expect(indicator.value).toBe(10);
		expect(playhead.hidden).toBe(false);
		audio.currentTime = 90;
		audio.dispatchEvent(new Event('timeupdate'));
		expect(indicator.value).toBe(20);
		expect(playhead.hidden).toBe(true);
	});

	it('keeps unknown durations indeterminate and reports invalid ranges', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { audio, element } = fixture();
		Object.defineProperty(audio, 'duration', {
			configurable: true,
			value: Infinity,
		});
		audio.dispatchEvent(new Event('durationchange'));
		expect(element.querySelector('progress').hasAttribute('value')).toBe(
			false,
		);
		const listener = vi.fn();
		element.addEventListener('audio-progress:error', listener);
		element.start = -2;
		await Promise.resolve();
		expect(listener).toHaveBeenCalledOnce();
		expect(listener.mock.calls[0][0].detail.phase).toBe('configuration');
		expect(error).toHaveBeenCalledOnce();
	});

	it('preserves authored content and cleans up old associations and reconnects', async () => {
		const { audio, element } = fixture();
		const input = document.createElement('input');
		input.value = 'Keep me';
		element.prepend(input);
		const indicator = element.querySelector('progress');
		element.remove();
		document.body.append(element);
		expect(element.querySelectorAll('progress')).toHaveLength(1);
		expect(element.firstChild).toBe(input);
		expect(input.value).toBe('Keep me');
		expect(element.shadowRoot).toBeNull();
		const other = document.createElement('audio');
		other.id = 'other';
		Object.defineProperty(other, 'duration', { value: 10 });
		document.body.append(other);
		element.htmlFor = 'other';
		await Promise.resolve();
		audio.currentTime = 80;
		audio.dispatchEvent(new Event('timeupdate'));
		expect(indicator.max).toBe(10);
		expect(indicator.value).toBe(0);
	});

	it('upgrades properties assigned before registration', () => {
		fixture();
		const name = 'audio-progress-late';
		const element = document.createElement(name);
		element.htmlFor = 'track';
		element.start = 12;
		element.label = 'Position';
		customElements.define(name, class extends AudioProgressElement {});
		document.body.append(element);
		expect(Object.hasOwn(element, 'start')).toBe(false);
		expect(element.getAttribute('start')).toBe('12');
		expect(element.label).toBe('Position');
	});
});
