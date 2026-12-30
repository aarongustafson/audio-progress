export interface AudioProgressLoadDetail {
	duration: number;
}

export interface AudioProgressErrorDetail {
	phase: 'configuration' | 'waveform' | 'storage' | 'render';
	error: Error;
}

export interface AudioProgressEventMap {
	'audio-progress:load': CustomEvent<AudioProgressLoadDetail>;
	'audio-progress:error': CustomEvent<AudioProgressErrorDetail>;
}

/** Read-only playback progress and a waveform in light DOM. */
export class AudioProgressElement extends HTMLElement {
	static readonly observedAttributes: string[];
	get htmlFor(): string | null;
	set htmlFor(value: string | null | undefined);
	get start(): number;
	set start(value: number | null | undefined);
	get end(): number | null;
	set end(value: number | null | undefined);
	get label(): string;
	set label(value: string | null | undefined);
	get cacheKey(): string | null;
	set cacheKey(value: string | null | undefined);
	playhead: boolean;
	get alignment(): string;
	set alignment(value: string | null | undefined);
	readonly loading: boolean;
	readonly waveformReady: boolean;
	readonly audio: HTMLAudioElement | null;
	/** Rebind references, retry failed analysis, or redraw after CSS changes. */
	refresh(): void;
	addEventListener<K extends keyof AudioProgressEventMap>(
		type: K,
		listener: (
			this: AudioProgressElement,
			event: AudioProgressEventMap[K],
		) => void,
		options?: boolean | AddEventListenerOptions,
	): void;
	addEventListener<K extends keyof HTMLElementEventMap>(
		type: K,
		listener: (this: HTMLElement, event: HTMLElementEventMap[K]) => void,
		options?: boolean | AddEventListenerOptions,
	): void;
	addEventListener(
		type: string,
		listener: EventListenerOrEventListenerObject | null,
		options?: boolean | AddEventListenerOptions,
	): void;
	removeEventListener<K extends keyof AudioProgressEventMap>(
		type: K,
		listener: (
			this: AudioProgressElement,
			event: AudioProgressEventMap[K],
		) => void,
		options?: boolean | EventListenerOptions,
	): void;
	removeEventListener<K extends keyof HTMLElementEventMap>(
		type: K,
		listener: (this: HTMLElement, event: HTMLElementEventMap[K]) => void,
		options?: boolean | EventListenerOptions,
	): void;
	removeEventListener(
		type: string,
		listener: EventListenerOrEventListenerObject | null,
		options?: boolean | EventListenerOptions,
	): void;
}

/** Clear component caches, optionally by authored key or absolute remote URL. */
export function clearWaveformCache(key?: string): Promise<void>;

declare global {
	interface HTMLElementTagNameMap {
		'audio-progress': AudioProgressElement;
	}
}
