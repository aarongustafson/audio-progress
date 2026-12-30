import { loadWaveform } from './waveform-cache.js';
export { clearWaveformCache } from './waveform-cache.js';

const events = [
	'timeupdate',
	'seeking',
	'seeked',
	'play',
	'pause',
	'ended',
	'waiting',
	'playing',
	'ratechange',
	'loadedmetadata',
	'durationchange',
	'emptied',
	'loadstart',
];
const styles = `
.audio-progress-view { display:block; position:relative; min-inline-size:0; }
.audio-progress-view canvas { display:block; inline-size:100%; block-size:var(--audio-progress-height, 5rem); }
.audio-progress-view[data-rtl] canvas { transform:scaleX(-1); }
.audio-progress-view [data-audio-progress-playhead] { position:absolute; inset:0; }
.audio-progress-view:not([data-ready]) [data-audio-progress-playhead] { display:none; }
.audio-progress-view progress { inline-size:100%; }
.audio-progress-view[data-ready]:not([data-native-fallback]) progress { position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%); }
.audio-progress-view [hidden] { display:none !important; }
`;

/**
 * Read-only playback progress and a shared, full-track waveform in light DOM.
 * @element audio-progress
 * @attr {string} for - ID of the associated audio element.
 * @attr {number} start - Start of the displayed range in seconds; defaults to zero.
 * @attr {number} end - End of the displayed range in seconds; defaults to duration.
 * @attr {string} label - Accessible progress name; defaults to Playback position.
 * @attr {string} cache-key - Stable identity for persistent local-file caching.
 * @attr {boolean} playhead - Show a playhead instead of coloring played bars.
 * @attr {string} alignment - Align bars at the top, middle, or bottom; defaults to middle.
 * @fires audio-progress:load - Waveform data available, with { duration }.
 * @fires audio-progress:error - Observable failure, with { phase, error }.
 * @cssprop [--audio-progress-color=CanvasText] - Waveform color.
 * @cssprop [--audio-progress-background=Canvas] - Waveform background.
 * @cssprop [--audio-progress-playhead-color=LinkText] - Playhead color.
 * @cssprop [--audio-progress-played-color=#007ac2] - Played waveform color.
 * @cssprop [--audio-progress-bar-width=3px] - Width of waveform bars.
 * @cssprop [--audio-progress-bar-gap=2px] - Space between waveform bars.
 * @cssprop [--audio-progress-bar-radius=0px] - Radius of the unanchored bar ends.
 * @cssprop [--audio-progress-playhead-width=2px] - Playhead width.
 * @cssprop [--audio-progress-height=5rem] - Visualization height.
 */
export class AudioProgressElement extends HTMLElement {
	static get observedAttributes() {
		return [
			'for',
			'start',
			'end',
			'label',
			'cache-key',
			'playhead',
			'alignment',
		];
	}

	constructor() {
		super();
		this._visible = false;
		this._loading = false;
		this._token = 0;
		this._onMedia = this._onMedia.bind(this);
		this._tick = this._tick.bind(this);
	}

	connectedCallback() {
		for (const name of [
			'htmlFor',
			'start',
			'end',
			'label',
			'cacheKey',
			'playhead',
			'alignment',
		])
			this._upgradeProperty(name);
		this._createView();
		this._directionObserver = new MutationObserver(() =>
			this._syncDirection(),
		);
		for (let node = this; node;) {
			this._directionObserver.observe(node, {
				attributes: true,
				attributeFilter: ['dir', 'class', 'style'],
			});
			node = node.parentElement || node.getRootNode().host;
		}
		this._motion = matchMedia('(prefers-reduced-motion: reduce)');
		this._theme = matchMedia('(prefers-color-scheme: dark)');
		this._contrast = matchMedia('(forced-colors: active)');
		this._onPreference = () => {
			this._sync();
			this._paint();
			this._animate();
		};
		for (const query of [this._motion, this._theme, this._contrast])
			query.addEventListener('change', this._onPreference);
		this._resize = new ResizeObserver(() => this._paint());
		this._resize.observe(this._view);
		this._intersection = new IntersectionObserver((entries) => {
			this._visible = entries.some((entry) => entry.isIntersecting);
			if (this._visible) this._load();
			this._animate();
		});
		this._intersection.observe(this);
		this.ownerDocument.addEventListener('visibilitychange', this._onMedia);
		this.refresh();
	}

	disconnectedCallback() {
		this._token++;
		this._loading = false;
		this._visible = false;
		cancelAnimationFrame(this._frame);
		this._intersection?.disconnect();
		this._resize?.disconnect();
		this._directionObserver?.disconnect();
		this._unbind();
		for (const query of [this._motion, this._theme, this._contrast])
			query?.removeEventListener('change', this._onPreference);
		this.ownerDocument.removeEventListener(
			'visibilitychange',
			this._onMedia,
		);
		this._source = null;
	}

	attributeChangedCallback(name, oldValue, newValue) {
		if (oldValue === newValue || !this.isConnected || this._scheduled)
			return;
		this._scheduled = true;
		queueMicrotask(() => {
			this._scheduled = false;
			if (this.isConnected) this.refresh();
		});
	}

	get htmlFor() {
		return this.getAttribute('for');
	}
	set htmlFor(value) {
		this._set('for', value);
	}
	get start() {
		return this.hasAttribute('start')
			? Number(this.getAttribute('start'))
			: 0;
	}
	set start(value) {
		this._set('start', value);
	}
	get end() {
		return this.hasAttribute('end')
			? Number(this.getAttribute('end'))
			: null;
	}
	set end(value) {
		this._set('end', value);
	}
	get label() {
		return this.getAttribute('label') ?? 'Playback position';
	}
	set label(value) {
		this._set('label', value);
	}
	get cacheKey() {
		return this.getAttribute('cache-key');
	}
	set cacheKey(value) {
		this._set('cache-key', value);
	}
	get playhead() {
		return this.hasAttribute('playhead');
	}
	set playhead(value) {
		this.toggleAttribute('playhead', Boolean(value));
	}
	get alignment() {
		return this.getAttribute('alignment') ?? 'middle';
	}
	set alignment(value) {
		this._set('alignment', value);
	}
	get loading() {
		return this._loading;
	}
	get waveformReady() {
		return Boolean(this._view?.hasAttribute('data-ready'));
	}
	get audio() {
		return this._audio ?? null;
	}

	_set(name, value) {
		if (value === null || value === undefined) this.removeAttribute(name);
		else this.setAttribute(name, String(value));
	}

	_upgradeProperty(name) {
		if (!Object.hasOwn(this, name)) return;
		const value = this[name];
		delete this[name];
		this[name] = value;
	}

	_createView() {
		if (this._view) return;
		this._view = document.createElement('span');
		this._view.className = 'audio-progress-view';
		const style = document.createElement('style');
		style.textContent = styles;
		this._progress = document.createElement('progress');
		this._canvas = document.createElement('canvas');
		this._playhead = document.createElement('canvas');
		this._playhead.setAttribute('data-audio-progress-playhead', '');
		for (const canvas of [this._canvas, this._playhead]) {
			canvas.setAttribute('aria-hidden', 'true');
			canvas.hidden = true;
		}
		this._colors = document.createElement('span');
		this._colors.setAttribute('aria-hidden', 'true');
		this._colors.style.cssText =
			'position:absolute;visibility:hidden;pointer-events:none;height:0;left:0;top:0;';
		this._view.append(
			style,
			this._canvas,
			this._playhead,
			this._progress,
			this._colors,
		);
		this.append(this._view);
	}

	_unbind() {
		for (const event of events)
			this._audio?.removeEventListener(event, this._onMedia);
		this._sourceObserver?.disconnect();
		this._audio = null;
	}

	/** Rebind references, retry failed analysis, or redraw after CSS changes. */
	refresh() {
		if (!this.isConnected || !this._view) return;
		this._syncDirection();
		this._failed = false;
		const target = this.htmlFor
			? this.ownerDocument.getElementById(this.htmlFor)
			: null;
		if (target !== this._audio) {
			this._unbind();
			if (target?.localName === 'audio') {
				this._audio = target;
				for (const event of events)
					target.addEventListener(event, this._onMedia);
				this._sourceObserver = new MutationObserver(this._onMedia);
				this._sourceObserver.observe(target, {
					attributes: true,
					attributeFilter: ['src', 'crossorigin', 'controls'],
					childList: true,
					subtree: true,
				});
			}
		}
		this._progress.setAttribute('aria-label', this.label);
		this._onMedia();
		this._paint();
	}

	_syncDirection() {
		this._view.toggleAttribute(
			'data-rtl',
			getComputedStyle(this).direction === 'rtl',
		);
	}

	_onMedia() {
		const source =
			this._audio?.currentSrc ||
			this._audio?.src ||
			this._audio?.querySelector('source[src]')?.src ||
			'';
		const identity = `${source}\n${this.cacheKey}\n${this._audio?.crossOrigin}`;
		if (identity !== this._source) {
			this._source = identity;
			this._token++;
			this._loading = false;
			this._waveform = null;
			this._failed = false;
			this._view.removeAttribute('data-ready');
			this._canvas.hidden = true;
		}
		this._url = source;
		this._sync();
		if (this._visible) this._load();
		this._animate();
	}

	_range() {
		const start = this.start;
		const end = this.end;
		if (!['top', 'middle', 'bottom'].includes(this.alignment))
			throw new Error('Alignment must be top, middle, or bottom.');
		if (
			!Number.isFinite(start) ||
			start < 0 ||
			(end !== null && (!Number.isFinite(end) || end <= start)) ||
			['start', 'end'].some(
				(name) =>
					this.hasAttribute(name) && !this.getAttribute(name).trim(),
			) ||
			!this.label.trim()
		)
			throw new Error(
				'Provide a nonempty label and a finite range with 0 <= start < end.',
			);
		if (!this._audio)
			throw new Error(
				'The for attribute must reference an audio element.',
			);
		const duration = this._audio.duration;
		if (!Number.isFinite(duration) || duration <= 0) return null;
		if (start >= duration || (end !== null && end > duration))
			throw new Error(
				'The displayed range must be within the audio duration.',
			);
		return { start, end: end ?? duration };
	}

	_sync() {
		const previous = this._rangeValue;
		this._rangeValue = null;
		try {
			this._rangeValue = this._range();
			this._configError = null;
		} catch (error) {
			if (this._configError !== error.message)
				this._report('configuration', error);
			this._configError = error.message;
		}
		const range = this._rangeValue;
		this._view.toggleAttribute(
			'data-native-fallback',
			!this.playhead &&
				(!this._audio?.controls ||
					this.start !== 0 ||
					this.end !== null ||
					this._contrast?.matches),
		);
		if (!range) {
			this._progress.removeAttribute('value');
			this._playhead.hidden = true;
			this._canvas.hidden = true;
			this._view.removeAttribute('data-ready');
			return;
		}
		const position = this._audio.currentTime;
		this._progress.max = range.end - range.start;
		this._progress.value = Math.max(
			0,
			Math.min(this._progress.max, position - range.start),
		);
		this._playhead.hidden =
			this.playhead && (position < range.start || position > range.end);
		this._paintPlayhead();
		if (
			!previous ||
			previous.start !== range.start ||
			previous.end !== range.end
		)
			this._paint();
	}

	async _load() {
		if (
			!this._url ||
			this._loading ||
			this._waveform ||
			this._failed ||
			!this._rangeValue
		)
			return;
		this._loading = true;
		const token = this._token;
		try {
			const { waveform, warnings } = await loadWaveform(this._url, {
				cacheKey: this.cacheKey,
				credentials:
					this._audio.crossOrigin === 'use-credentials'
						? 'include'
						: 'same-origin',
			});
			if (token !== this._token || !this.isConnected) return;
			this._waveform = waveform;
			for (const warning of warnings) this._report('storage', warning);
			if (token !== this._token || !this.isConnected) return;
			this._paint();
			this._loading = false;
			this._animate();
			this.dispatchEvent(
				new CustomEvent('audio-progress:load', {
					bubbles: true,
					composed: true,
					detail: { duration: waveform.duration },
				}),
			);
		} catch (error) {
			if (token !== this._token || !this.isConnected) return;
			this._failed = true;
			this._report('waveform', error);
		} finally {
			if (token === this._token) this._loading = false;
		}
	}

	_color(property, fallback) {
		this._colors.style.color = `var(${property}, ${fallback})`;
		return getComputedStyle(this._colors).color;
	}

	_length(property, fallback, allowZero = false) {
		const value =
			getComputedStyle(this).getPropertyValue(property).trim() ||
			fallback;
		this._colors.style.width = value;
		const length = this._colors.getBoundingClientRect().width;
		if (
			!CSS.supports('width', value) ||
			(value !== '0' && !CSS.supports('width', `calc(${value} + 0px)`)) ||
			!Number.isFinite(length) ||
			length < 0 ||
			(!allowZero && length === 0)
		) {
			throw new Error(
				`${property} must be a ${allowZero ? 'nonnegative' : 'positive'} CSS length.`,
			);
		}
		return length;
	}

	_paint() {
		if (!this.isConnected || !this._waveform || !this._rangeValue) return;
		this._canvas.hidden = false;
		const { width, height } = this._canvas.getBoundingClientRect();
		const logicalWidth = this._view.getBoundingClientRect().width;
		const logicalHeight = height || 80;
		if (!(logicalWidth > 0)) return;
		const ratio = devicePixelRatio || 1;
		for (const canvas of [this._canvas, this._playhead]) {
			canvas.width = Math.max(
				1,
				Math.round((width || logicalWidth) * ratio),
			);
			canvas.height = Math.max(1, Math.round(logicalHeight * ratio));
		}
		const context = this._canvas.getContext('2d');
		const overlay = this._playhead.getContext('2d');
		if (!context || !overlay) {
			this._canvas.hidden = true;
			this._view.removeAttribute('data-ready');
			this._report(
				'render',
				new Error('Canvas 2D rendering is unavailable.'),
			);
			return;
		}
		let barWidth;
		let barGap;
		let barRadius;
		try {
			barWidth = Math.max(
				1,
				Math.round(
					this._length('--audio-progress-bar-width', '3px') * ratio,
				),
			);
			barGap = Math.max(
				0,
				Math.round(
					this._length('--audio-progress-bar-gap', '2px', true) *
						ratio,
				),
			);
			barRadius =
				this._length('--audio-progress-bar-radius', '0px', true) *
				ratio;
			this._headWidth = Math.max(
				1,
				Math.round(
					this._length('--audio-progress-playhead-width', '2px') *
						ratio,
				),
			);
		} catch (error) {
			this._canvas.hidden = true;
			this._view.removeAttribute('data-ready');
			this._report('render', error);
			return;
		}
		this._barWidth = barWidth;
		this._barStride = barWidth + barGap;
		this._playedBoundary = null;
		context.fillStyle = this._color(
			'--audio-progress-background',
			'Canvas',
		);
		context.fillRect(0, 0, this._canvas.width, this._canvas.height);
		context.fillStyle = this._color('--audio-progress-color', 'CanvasText');
		this._headColor = this._color(
			'--audio-progress-playhead-color',
			'LinkText',
		);
		overlay.fillStyle = this._color(
			'--audio-progress-played-color',
			'#007ac2',
		);
		const matchingColors =
			!this.playhead &&
			!this._contrast?.matches &&
			context.fillStyle === overlay.fillStyle;
		if (matchingColors && !this._matchingColorsWarning) {
			console.warn(
				'audio-progress: --audio-progress-color and --audio-progress-played-color match; playback progress will not be visible in the waveform. Use different colors or enable playhead.',
			);
		}
		this._matchingColorsWarning = matchingColors;
		const { start, end } = this._rangeValue;
		const { peaks, duration } = this._waveform;
		const alignment = this.alignment;
		for (let x = 0; x < this._canvas.width; x += barWidth + barGap) {
			const first = Math.floor(
				((start + ((end - start) * x) / this._canvas.width) /
					duration) *
					peaks.length,
			);
			const last = Math.min(
				peaks.length,
				Math.ceil(
					((start +
						((end - start) *
							Math.min(
								x + barWidth + barGap,
								this._canvas.width,
							)) /
							this._canvas.width) /
						duration) *
						peaks.length,
				),
			);
			let peak = 0;
			for (let index = first; index < last; index++)
				peak = Math.max(peak, peaks[index]);
			const bar = Math.max(ratio, peak * this._canvas.height);
			const y =
				alignment === 'top'
					? 0
					: alignment === 'bottom'
						? this._canvas.height - bar
						: (this._canvas.height - bar) / 2;
			const radius = Math.min(barRadius, barWidth / 2, bar / 2);
			if (radius > 0) {
				const top = alignment === 'top' ? 0 : radius;
				const bottom = alignment === 'bottom' ? 0 : radius;
				const path = new Path2D();
				path.roundRect(x, y, barWidth, bar, [top, top, bottom, bottom]);
				context.fill(path);
				if (!this.playhead) overlay.fill(path);
			} else {
				context.fillRect(x, y, barWidth, bar);
				if (!this.playhead) overlay.fillRect(x, y, barWidth, bar);
			}
		}
		this._canvas.hidden = false;
		this._view.setAttribute('data-ready', '');
		this._paintPlayhead();
	}

	_paintPlayhead() {
		if (!this.waveformReady || !this._rangeValue) return;
		const fraction = this._progress.value / this._progress.max;
		if (!this.playhead) {
			const width = this._playhead.width;
			const position = fraction * width;
			const index = Math.floor(position / this._barStride);
			const start = index * this._barStride;
			const visibleWidth = Math.min(this._barWidth, width - start);
			const boundary = Math.min(
				width,
				(index + (position - start >= visibleWidth / 2 ? 1 : 0)) *
					this._barStride,
			);
			if (boundary !== this._playedBoundary) {
				this._playhead.style.clipPath = `inset(0 ${100 * (1 - boundary / width)}% 0 0)`;
				this._playedBoundary = boundary;
			}
			return;
		}
		this._playedBoundary = null;
		this._playhead.style.clipPath = 'none';
		const context = this._playhead.getContext('2d');
		if (!context) return;
		context.clearRect(0, 0, this._playhead.width, this._playhead.height);
		const thickness = Math.min(this._playhead.width, this._headWidth);
		context.fillStyle = this._headColor;
		context.fillRect(
			Math.min(
				this._playhead.width - thickness,
				fraction * this._playhead.width,
			),
			0,
			thickness,
			this._playhead.height,
		);
	}

	_animate() {
		cancelAnimationFrame(this._frame);
		if (
			this.waveformReady &&
			this._visible &&
			this.isConnected &&
			this._audio &&
			!this._playhead.hidden &&
			!this._audio.paused &&
			!this._audio.ended &&
			!this.ownerDocument.hidden &&
			!this._motion.matches
		) {
			this._frame = requestAnimationFrame(this._tick);
		}
	}

	_tick() {
		this._sync();
		this._animate();
	}

	_report(phase, error) {
		console.error(`audio-progress (${phase}):`, error);
		this.dispatchEvent(
			new CustomEvent('audio-progress:error', {
				bubbles: true,
				composed: true,
				detail: { phase, error },
			}),
		);
	}
}
