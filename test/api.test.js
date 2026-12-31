import { readFile } from 'node:fs/promises';
import { describe, it, expect } from 'vitest';
import * as entry from '../index.js';
import '../define.js';

const localizationFields = [
	['mark-added-message', 'markAddedMessage'],
	['mark-removed-message', 'markRemovedMessage'],
	['marks-removed-message', 'marksRemovedMessage'],
	['highlight-added-message', 'highlightAddedMessage'],
	['highlight-removed-message', 'highlightRemovedMessage'],
	['marks-description-message', 'marksDescriptionMessage'],
	['mark-description-message', 'markDescriptionMessage'],
	['unlabeled-mark-label', 'unlabeledMarkLabel'],
	['unlabeled-highlight-label', 'unlabeledHighlightLabel'],
];

describe('published API', () => {
	it('keeps the manifest, declaration, runtime, and published module graph aligned', async () => {
		const manifest = JSON.parse(
			await readFile('custom-elements.json', 'utf8'),
		);
		const pkg = JSON.parse(await readFile('package.json', 'utf8'));
		const declaration = await readFile('audio-progress.d.ts', 'utf8');
		const component = manifest.modules.find(
			({ path }) => path === 'audio-progress.js',
		).declarations[0];
		expect(component.attributes.map(({ name }) => name).sort()).toEqual(
			[...entry.AudioProgressElement.observedAttributes].sort(),
		);
		for (const { name } of component.members) {
			expect(
				Object.getOwnPropertyDescriptor(
					entry.AudioProgressElement.prototype,
					name,
				),
			).toBeDefined();
			expect(declaration).toContain(name);
		}
		for (const { name, fieldName } of component.attributes) {
			if (!fieldName) continue;
			expect(component.members).toContainEqual(
				expect.objectContaining({
					kind: 'field',
					name: fieldName,
					attribute: name,
				}),
			);
		}
		for (const [attribute, name] of localizationFields) {
			expect(component.members).toContainEqual(
				expect.objectContaining({
					kind: 'field',
					name,
					attribute,
					reflects: true,
					type: { text: 'string | null' },
				}),
			);
		}
		expect(component.cssProperties.map(({ name }) => name)).toEqual(
			expect.arrayContaining([
				'--audio-progress-played-color',
				'--audio-progress-bar-width',
				'--audio-progress-bar-gap',
				'--audio-progress-bar-radius',
				'--audio-progress-playhead-width',
			]),
		);
		expect(component.cssProperties).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					name: '--audio-progress-mark-color',
					default: 'LinkText',
				}),
				expect.objectContaining({
					name: '--audio-progress-highlight-color',
					default: 'color-mix(in srgb, Mark 33%, transparent)',
				}),
			]),
		);
		expect(Object.keys(entry).sort()).toEqual([
			'AudioProgressElement',
			'clearWaveformCache',
		]);
		expect(pkg.files).toEqual(
			expect.arrayContaining([
				'waveform.js',
				'waveform-cache.js',
				'audio-progress.d.ts',
			]),
		);
		for (const { path, exports = [] } of manifest.modules) {
			if (path === 'waveform-cache.js') continue;
			const module = await import(/* @vite-ignore */ `../${path}`);
			for (const item of exports.filter(({ kind }) => kind === 'js'))
				expect(module[item.name]).toBeTypeOf('function');
		}
	});

	it.each(localizationFields)(
		'reflects the authored %s localization value through %s',
		(attribute, property) => {
			const element = document.createElement('audio-progress');
			expect(element[property]).toBeNull();
			element[property] = 'authored value';
			expect(element.getAttribute(attribute)).toBe('authored value');
			element.setAttribute(attribute, 'updated value');
			expect(element[property]).toBe('updated value');
			element[property] = null;
			expect(element.hasAttribute(attribute)).toBe(false);
			element[property] = 'another value';
			element[property] = undefined;
			expect(element.hasAttribute(attribute)).toBe(false);
			expect(element[property]).toBeNull();
		},
	);
});
