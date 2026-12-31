import { describe, it, expect, afterEach, vi } from 'vitest';
import '../define.js';

afterEach(() => {
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

function fixture(attributes = {}, { notify = true } = {}) {
	const audio = document.createElement('audio');
	audio.id = 'track';
	Object.defineProperty(audio, 'duration', {
		configurable: true,
		value: 7200,
	});
	audio.currentTime = 30;
	const element = document.createElement('audio-progress');
	element.htmlFor = 'track';
	for (const [name, value] of Object.entries(attributes))
		element.setAttribute(name, value);
	element.ariaNotify = notify ? vi.fn() : null;
	document.body.append(audio, element);
	return { element, progress: element.querySelector('progress') };
}

const announced = (element) =>
	element.ariaNotify.mock.calls.map(([message]) => message);

const description = (progress) =>
	document.getElementById(progress.getAttribute('aria-describedby'))
		?.textContent;

describe('marks and highlight', () => {
	it('adds and removes marks through the marks attribute', () => {
		const { element } = fixture();
		const verse = element.addMark({ time: 12.5, label: 'Verse' });
		element.addMark({ time: 40, color: 'tomato' });
		expect(JSON.parse(element.getAttribute('marks'))).toEqual([
			{ time: 12.5, label: 'Verse' },
			{ time: 40, color: 'tomato' },
		]);
		expect(element.marks[0]).toEqual(verse);
		expect(Object.isFrozen(element.marks)).toBe(true);
		expect(Object.isFrozen(verse)).toBe(true);
		expect(element.removeMark({ time: 12.5 })).toBe(false);
		expect(element.removeMark({ time: 12.5, label: 'Verse' })).toBe(true);
		expect(element.marks).toEqual([{ time: 40, color: 'tomato' }]);
		element.removeAllMarks();
		expect(element.marks).toEqual([]);
		expect(element.hasAttribute('marks')).toBe(false);
	});

	it('keeps one highlight', () => {
		const { element } = fixture();
		element.addHighlight({ start: 1, end: 2 });
		element.addHighlight({ start: 3, end: 4, label: 'Loop' });
		expect(element.highlight).toEqual({ start: 3, end: 4, label: 'Loop' });
		expect(Object.isFrozen(element.highlight)).toBe(true);
		expect(element.removeHighlight()).toBe(true);
		expect(element.highlight).toBeNull();
		expect(element.removeHighlight()).toBe(false);
	});

	it('rejects invalid input and reports invalid attributes without breaking progress', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { element, progress } = fixture();
		for (const mark of [
			null,
			{},
			{ time: -1 },
			{ time: '1' },
			{ time: 1, label: 2 },
		])
			expect(() => element.addMark(mark)).toThrow(TypeError);
		expect(() => element.addHighlight({ start: 2, end: 2 })).toThrow(
			TypeError,
		);
		expect(element.hasAttribute('marks')).toBe(false);
		expect(error).not.toHaveBeenCalled();
		element.setAttribute('marks', '[{"time":');
		element.setAttribute('highlight', '{"start":5}');
		expect(element.marks).toEqual([]);
		expect(element.highlight).toBeNull();
		expect(error).toHaveBeenCalledTimes(2);
		expect(progress.value).toBe(30);
	});

	it.each([
		['marks', '[', [], '[{"time":2,"label":"Verse"}]'],
		['highlight', '{', null, '{"start":1,"end":3,"label":"Loop"}'],
	])(
		'lets error listeners inspect and repair an invalid %s attribute',
		(name, invalid, fallback, repaired) => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const { element, progress } = fixture();
			const seen = [];
			element.addEventListener('audio-progress:error', (event) => {
				if (event.detail.phase !== 'configuration') return;
				if (seen.length < 3) {
					seen.push(null);
					seen[seen.length - 1] = event.target[name];
				}
			});
			element.setAttribute(name, invalid);
			expect(seen).toEqual([fallback]);
			element.setAttribute(name, repaired);
			expect(element[name]).toEqual(JSON.parse(repaired));
			expect(description(progress)).toContain(
				name === 'marks' ? 'Verse at 2 seconds' : 'Loop highlighted',
			);
		},
	);

	it('keeps a synchronous annotation repair made by an error listener', () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { element, progress } = fixture();
		element.addEventListener('audio-progress:error', () => {
			element.setAttribute('marks', '[{"time":2,"label":"Verse"}]');
		});
		element.setAttribute('marks', '[');
		expect(description(progress)).toBe('Marks: Verse at 2 seconds');
		expect(element.marks).toEqual([{ time: 2, label: 'Verse' }]);
	});

	it('uses a message attribute repaired by a configuration error listener', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { element, progress } = fixture({
			lang: 'es',
			marks: '[{"time":2,"label":"Verso"}]',
		});
		element.addEventListener('audio-progress:error', () => {
			element.setAttribute(
				'mark-description-message',
				'Marca {label}: {time}',
			);
		});
		element.setAttribute('mark-description-message', '{unknown}');
		expect(description(progress)).toBe('Marks: Marca Verso: 2 segundos');
		expect(error).toHaveBeenCalledOnce();
	});

	it('validates each replacement until the listener supplies a valid message', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { element, progress } = fixture({
			marks: '[{"time":2,"label":"Verse"}]',
		});
		let reports = 0;
		element.addEventListener('audio-progress:error', () => {
			reports++;
			element.setAttribute(
				'mark-description-message',
				reports === 1 ? '{another-unknown}' : 'Mark {label}: {time}',
			);
		});
		element.setAttribute('mark-description-message', '{unknown}');
		expect(description(progress)).toBe('Marks: Mark Verse: 2 seconds');
		expect(reports).toBe(2);
		expect(error).toHaveBeenCalledTimes(2);
	});

	it('uses a repaired announcement template in the current announcement', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { element } = fixture({ lang: 'es' });
		element.setAttribute('mark-added-message', '{unknown}');
		element.addEventListener('audio-progress:error', () => {
			element.setAttribute('mark-added-message', 'Marca {label}: {time}');
		});
		element.addMark({ time: 2, label: 'Verso' });
		expect(announced(element)).toEqual(['Marca Verso: 2 segundos']);
		expect(error).toHaveBeenCalledOnce();
	});

	it('uses an element message set while reporting invalid page configuration', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const config = document.createElement('script');
		config.type = 'application/json';
		config.setAttribute('data-audio-progress-config', '');
		config.textContent = '{';
		const { element, progress } = fixture({
			marks: '[{"time":2,"label":"Verse"}]',
		});
		element.addEventListener('audio-progress:error', () => {
			element.setAttribute(
				'mark-description-message',
				'Mark {label}: {time}',
			);
		});
		document.body.append(config);
		element.refresh();
		expect(description(progress)).toBe('Marks: Mark Verse: 2 seconds');
		expect(error).toHaveBeenCalledOnce();
	});

	it('announces changes made by method calls with spoken times', () => {
		const { element } = fixture({
			marks: '[{"time":1}]',
			highlight: '{"start":1,"end":2}',
		});
		expect(element.ariaNotify).not.toHaveBeenCalled();
		const verse = element.addMark({ time: 65.5, label: 'Verse $&' });
		element.removeMark(verse);
		element.addMark({ time: 3720 });
		element.removeAllMarks();
		element.removeAllMarks();
		element.addHighlight({ start: 0, end: 59.96 });
		element.removeHighlight();
		expect(announced(element)).toEqual([
			'Verse $& mark added at 1 minute, 5.5 seconds',
			'Verse $& removed from 1 minute, 5.5 seconds',
			'Untitled mark added at 1 hour, 2 minutes',
			'All marks removed',
			'Section highlighted from 0 seconds to 1 minute',
			'Highlight removed',
		]);
	});

	it('prefers element messages over page messages and localizes times', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const config = document.createElement('script');
		config.type = 'application/json';
		config.setAttribute('data-audio-progress-config', '');
		config.textContent = JSON.stringify({
			'mark-added-message': 'Marca {label} en {time}',
			'highlight-removed-message': 'Resaltado eliminado',
		});
		document.body.append(config);
		const { element } = fixture({ lang: 'es' });
		element.addMark({ time: 65, label: 'A' });
		element.markAddedMessage = '{label}: {time}';
		element.addMark({ time: 2, label: 'B' });
		element.addHighlight({ start: 1, end: 2 });
		element.removeHighlight();
		element.markAddedMessage = '{nope}';
		element.addMark({ time: 2, label: 'C' });
		expect(announced(element)).toEqual([
			'Marca A en 1 minuto y 5 segundos',
			'B: 2 segundos',
			'Section highlighted from 1 segundo to 2 segundos',
			'Resaltado eliminado',
			'Marca C en 2 segundos',
		]);
		expect(error).toHaveBeenCalledOnce();
	});

	it('describes the current marks and highlight on the progress element', () => {
		const { element, progress } = fixture({
			marks: '[{"time":40,"label":"Chorus"},{"time":2}]',
		});
		expect(description(progress)).toBe(
			'Marks: Untitled at 2 seconds; Chorus at 40 seconds',
		);
		element.addHighlight({ start: 1, end: 3, label: 'Loop' });
		expect(description(progress)).toBe(
			'Marks: Untitled at 2 seconds; Chorus at 40 seconds. Loop highlighted from 1 second to 3 seconds',
		);
		element.removeAllMarks();
		element.removeHighlight();
		expect(progress.hasAttribute('aria-describedby')).toBe(false);
	});

	it('uses a status region when ariaNotify is unavailable', async () => {
		const { element } = fixture({}, { notify: false });
		element.addMark({ time: 1, label: 'A' });
		element.addMark({ time: 2, label: 'B' });
		await Promise.resolve();
		expect(element.querySelector('[role="status"]').textContent).toBe(
			'A mark added at 1 second. B mark added at 2 seconds',
		);
	});
});
