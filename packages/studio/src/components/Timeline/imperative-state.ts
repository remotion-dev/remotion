export const createTimelineState = () => {
	let currentFrame = 0;
	let currentZoom = 1;
	let currentDuration = 1;
	let currentFps = 1;
	let currentDimensions = {width: 1, height: 1};

	const getCurrentZoom = () => {
		return currentZoom;
	};

	const setCurrentZoom = (z: number) => {
		currentZoom = z;
	};

	const getCurrentFrame = () => {
		return currentFrame;
	};

	const setCurrentFrame = (f: number) => {
		currentFrame = f;
	};

	const getCurrentDuration = () => {
		return currentDuration;
	};

	const setCurrentDuration = (d: number) => {
		currentDuration = d;
	};

	const getCurrentFps = () => {
		return currentFps;
	};

	const setCurrentFps = (d: number) => {
		currentFps = d;
	};

	const getCurrentDimensions = () => {
		return currentDimensions;
	};

	const setCurrentDimensions = (width: number, height: number) => {
		if (
			currentDimensions.width === width &&
			currentDimensions.height === height
		) {
			return;
		}

		currentDimensions = {width, height};
	};

	return {
		getCurrentZoom,
		setCurrentZoom,
		getCurrentFrame,
		setCurrentFrame,
		getCurrentDuration,
		setCurrentDuration,
		getCurrentFps,
		setCurrentFps,
		getCurrentDimensions,
		setCurrentDimensions,
	};
};
