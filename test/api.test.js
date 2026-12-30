import { readFile } from 'node:fs/promises';
import { describe, it, expect } from 'vitest';
import * as entry from '../index.js';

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
});
