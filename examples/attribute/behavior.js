export function mount(root) {
	const waveform = root.querySelector('audio-progress');
	const button = root.querySelector('[data-clip-view]');
	const toggle = () => {
		const fullTrack = waveform.end !== null;
		if (fullTrack) {
			waveform.start = 0;
			waveform.end = null;
		} else {
			waveform.start = 2.5;
			waveform.end = 6.5;
		}
		button.textContent = fullTrack
			? 'Show the clip'
			: 'Show the full track';
	};
	button.addEventListener('click', toggle);
	return () => button.removeEventListener('click', toggle);
}
