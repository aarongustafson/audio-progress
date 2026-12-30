import {
	AudioProgressElement,
	clearWaveformCache,
} from '@aarongustafson/audio-progress';
import { defineAudioProgress } from '@aarongustafson/audio-progress/define.js';

const waveform = new AudioProgressElement();
waveform.htmlFor = 'song';
waveform.start = 2;
waveform.end = null;
waveform.cacheKey = 'song-1';
waveform.label = 'Playback position';
waveform.playhead = true;
waveform.alignment = 'bottom';
waveform.alignment = null;
waveform.refresh();
waveform.audio?.pause();
const listener = (event: CustomEvent<{ duration: number }>) => {
	event.detail.duration.toFixed(2);
};
waveform.addEventListener('audio-progress:load', listener);
waveform.removeEventListener('audio-progress:load', listener);
waveform.addEventListener('audio-progress:error', (event) => {
	console.error(event.detail.phase, event.detail.error.message);
});
const clickListener = (event: MouseEvent) => console.log(event.clientX);
waveform.addEventListener('click', clickListener);
waveform.removeEventListener('click', clickListener);
defineAudioProgress();
void clearWaveformCache();
