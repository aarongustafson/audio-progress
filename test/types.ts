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
const mark = waveform.addMark({ time: 1.5, label: 'Verse', color: 'gold' });
const removed: boolean = waveform.removeMark(mark);
waveform.removeAllMarks();
waveform.addHighlight({ start: 1, end: 2 }).end.toFixed(1);
waveform.removeHighlight();
waveform.marks.forEach(({ time }) => time.toFixed(1));
waveform.highlight?.start.toFixed(1);
waveform.markAddedMessage = '{label}: {time}';
waveform.unlabeledHighlightLabel = null;
// @ts-expect-error marks is read-only
waveform.marks = [];
// @ts-expect-error time is required
waveform.addMark({ label: 'Missing' });
void removed;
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
