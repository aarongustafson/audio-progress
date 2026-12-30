export function mount(root) {
	const input = root.querySelector('input');
	const audio = root.querySelector('audio');
	let url;
	const change = () => {
		if (!input.files[0]) return;
		audio.pause();
		if (url) URL.revokeObjectURL(url);
		url = URL.createObjectURL(input.files[0]);
		audio.src = url;
		audio.load();
	};
	input.addEventListener('change', change);
	return () => {
		input.removeEventListener('change', change);
		audio.pause();
		audio.removeAttribute('src');
		audio.load();
		if (url) URL.revokeObjectURL(url);
	};
}
