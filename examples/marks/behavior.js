export function mount(root) {
	const audio = root.querySelector('audio');
	const progress = root.querySelector('audio-progress');
	const add = root.querySelector('[data-add-mark]');
	const remove = root.querySelector('[data-remove-marks]');
	const addMark = () =>
		progress.addMark({ time: audio.currentTime, label: 'Favorite' });
	const removeMarks = () => progress.removeAllMarks();
	add.addEventListener('click', addMark);
	remove.addEventListener('click', removeMarks);
	add.disabled = remove.disabled = false;
	return () => {
		add.removeEventListener('click', addMark);
		remove.removeEventListener('click', removeMarks);
		add.disabled = remove.disabled = true;
	};
}
