/** Validation, spoken times, and message templates for marks and highlights. */

export const messages = {
	'mark-added-message': {
		text: '{label} mark added at {time}',
		tokens: ['label', 'time'],
	},
	'mark-removed-message': {
		text: '{label} removed from {time}',
		tokens: ['label', 'time'],
	},
	'marks-removed-message': { text: 'All marks removed', tokens: [] },
	'highlight-added-message': {
		text: '{label} highlighted from {start} to {end}',
		tokens: ['label', 'start', 'end'],
	},
	'highlight-removed-message': { text: 'Highlight removed', tokens: [] },
	'marks-description-message': { text: 'Marks: {marks}', tokens: ['marks'] },
	'mark-description-message': {
		text: '{label} at {time}',
		tokens: ['label', 'time'],
	},
	'unlabeled-mark-label': { text: 'Untitled', tokens: [] },
	'unlabeled-highlight-label': { text: 'Section', tokens: [] },
};

const isTime = (value) => Number.isFinite(value) && value >= 0;

function annotation(input, times) {
	if (!input || typeof input !== 'object' || Array.isArray(input))
		throw new TypeError('Marks and highlights must be objects.');
	const result = {};
	for (const key of times) {
		if (!isTime(input[key]))
			throw new TypeError(`${key} must be a time in seconds, 0 or more.`);
		result[key] = input[key];
	}
	for (const key of ['label', 'color']) {
		const value = input[key];
		if (value === undefined || value === null) continue;
		if (typeof value !== 'string')
			throw new TypeError(`${key} must be a string.`);
		if (value.trim()) result[key] = value;
	}
	if (
		result.color &&
		globalThis.CSS?.supports?.('color', result.color) === false
	)
		throw new TypeError(`"${result.color}" is not a CSS color.`);
	return Object.freeze(result);
}

export const toMark = (input) => annotation(input, ['time']);

export function toHighlight(input) {
	const highlight = annotation(input, ['start', 'end']);
	if (highlight.end <= highlight.start)
		throw new TypeError('end must be greater than start.');
	return highlight;
}

export function toMarks(input) {
	if (!Array.isArray(input))
		throw new TypeError('marks must be a JSON array.');
	return Object.freeze(input.map(toMark));
}

export function spokenTime(seconds, locale) {
	const tenths = Math.round(seconds * 10);
	const parts = [
		['hour', Math.floor(tenths / 36000)],
		['minute', Math.floor((tenths % 36000) / 600)],
		['second', (tenths % 600) / 10],
	].filter(([, value]) => value);
	if (!parts.length) parts.push(['second', 0]);
	return new Intl.ListFormat(locale, { type: 'unit' }).format(
		parts.map(([unit, value]) =>
			new Intl.NumberFormat(locale, {
				style: 'unit',
				unit,
				unitDisplay: 'long',
			}).format(value),
		),
	);
}

export function checkTemplate(name, template) {
	const unknown = [...template.matchAll(/\{([^{}]*)\}/g)].find(
		([, token]) => !messages[name].tokens.includes(token),
	);
	if (unknown)
		throw new TypeError(`${name} contains unknown token ${unknown[0]}.`);
}

export const fill = (template, values) =>
	template.replace(/\{([^{}]*)\}/g, (match, token) => values[token] ?? match);

export function parsePageMessages(scripts) {
	if (scripts.length > 1)
		throw new Error('Use only one data-audio-progress-config script.');
	const [script] = scripts;
	if (
		script.localName !== 'script' ||
		script.type.trim().toLowerCase() !== 'application/json' ||
		script.getAttribute('data-audio-progress-config') !== ''
	)
		throw new Error(
			'Use an application/json script with an empty data-audio-progress-config attribute.',
		);
	const config = JSON.parse(script.textContent);
	if (!config || typeof config !== 'object' || Array.isArray(config))
		throw new Error('The configuration must be a JSON object.');
	for (const [name, value] of Object.entries(config)) {
		if (!Object.hasOwn(messages, name) || typeof value !== 'string')
			throw new Error(`Unsupported configuration entry: ${name}.`);
		checkTemplate(name, value);
	}
	return config;
}
