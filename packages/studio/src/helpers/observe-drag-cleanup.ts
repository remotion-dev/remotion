export const observeDragCleanup = (clear: (event: Event) => void) => {
	const controller = new AbortController();
	const {signal} = controller;
	window.addEventListener('dragend', clear, {capture: true, signal});
	window.addEventListener('drop', clear, {capture: true, signal});
	window.addEventListener('blur', clear, {signal});
	window.addEventListener('remotion-browser-studio-pointerleave', clear, {
		signal,
	});
	document.addEventListener(
		'visibilitychange',
		(event) => {
			if (document.hidden) {
				clear(event);
			}
		},
		{signal},
	);
	return () => controller.abort();
};
