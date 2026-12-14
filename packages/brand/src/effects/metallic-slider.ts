import {createEffect} from 'remotion';

export const metallicSlider = createEffect<
	{readonly mix?: number; readonly reflectionPerspective?: number},
	CanvasRenderingContext2D
>({
	type: 'dev.remotion.brand.metallic-slider',
	label: 'Metallic slider',
	documentationLink: null,
	backend: '2d',
	calculateKey: ({mix = 1, reflectionPerspective = 0}) =>
		`metallic-slider-${mix}-${reflectionPerspective}`,
	setup: (target) => {
		const context = target.getContext('2d', {willReadFrequently: true});
		if (!context) {
			throw new Error('Metallic slider requires a 2D canvas.');
		}

		return context;
	},
	apply: ({
		source,
		width,
		height,
		state: context,
		params: {mix = 1, reflectionPerspective = 0},
	}) => {
		context.clearRect(0, 0, width, height);
		context.drawImage(source, 0, 0, width, height);
		if (mix === 0) {
			return;
		}

		const {data} = context.getImageData(0, 0, width, height);
		let top = height;
		let bottom = -1;
		let leftTip = width;
		let rightTip = -1;

		// The blue thumb extends above and below the narrower filled track.
		// Its topmost scanline stays centered on the live input value.
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const i = (y * width + x) * 4;
				if (data[i + 3] < 128 || data[i + 2] - data[i] < 80) {
					continue;
				}

				top = Math.min(top, y);
				bottom = y;
				if (y === top) {
					leftTip = Math.min(leftTip, x);
					rightTip = x;
				}
			}
		}

		if (bottom < top) {
			return;
		}

		const cx = (leftTip + rightTip + 1) / 2;
		const radius = (bottom - top + 1) / 2;
		const cy = top + radius;
		const trackHeight = radius * 0.66;
		const trackTop = cy - trackHeight / 2;
		const trackBottom = cy + trackHeight / 2;
		const centerRow = Math.floor(cy) * width * 4;
		let trackLeft = 0;
		let trackRight = width;
		while (trackLeft < width && data[centerRow + trackLeft * 4 + 3] < 128) {
			trackLeft++;
		}

		while (
			trackRight > trackLeft &&
			data[centerRow + (trackRight - 1) * 4 + 3] < 128
		) {
			trackRight--;
		}

		if (trackRight - trackLeft < radius) {
			return;
		}

		// Paint the measured contour once. Clipping a second bevel to the
		// rasterized native edge would leave the original edge color showing.
		context.clearRect(0, 0, width, height);
		const trackWidth = trackRight - trackLeft;
		const lip = radius * 0.045;
		const rim = context.createLinearGradient(0, trackTop, 0, trackBottom);
		rim.addColorStop(0, '#141414');
		rim.addColorStop(0.5, '#262626');
		rim.addColorStop(1, '#494949');
		context.fillStyle = rim;
		context.beginPath();
		context.roundRect(
			trackLeft,
			trackTop,
			trackWidth,
			trackHeight,
			trackHeight / 2,
		);
		context.fill();

		context.save();
		context.beginPath();
		context.roundRect(
			trackLeft + lip,
			trackTop + lip,
			trackWidth - 2 * lip,
			trackHeight - 2 * lip,
			trackHeight / 2 - lip,
		);
		context.clip();
		const progress = context.createLinearGradient(0, trackTop, 0, trackBottom);
		progress.addColorStop(0, '#949494');
		progress.addColorStop(0.19, '#e3e3e3');
		progress.addColorStop(0.36, '#d1d1d1');
		progress.addColorStop(0.8, '#a8a8a8');
		progress.addColorStop(1, '#797979');
		context.fillStyle = progress;
		context.fillRect(0, trackTop, cx, trackHeight);

		const groove = context.createLinearGradient(0, trackTop, 0, trackBottom);
		groove.addColorStop(0, '#0c0c0c');
		groove.addColorStop(0.34, '#151515');
		groove.addColorStop(0.85, '#1b1b1b');
		groove.addColorStop(1, '#292929');
		context.fillStyle = groove;
		context.fillRect(cx, trackTop, width - cx, trackHeight);
		context.restore();

		const bevel = context.createLinearGradient(
			cx,
			cy - radius,
			cx,
			cy + radius,
		);
		bevel.addColorStop(0, '#f1f1f0');
		bevel.addColorStop(0.42, '#c7c7c6');
		bevel.addColorStop(0.86, '#919190');
		bevel.addColorStop(1, '#666665');
		context.fillStyle = bevel;
		context.beginPath();
		context.arc(cx, cy, radius, 0, Math.PI * 2);
		context.fill();

		const angle = (reflectionPerspective * Math.PI) / 180;
		const steel = context.createConicGradient(angle - Math.PI * 0.54, cx, cy);
		for (const halfTurn of [0, 0.5]) {
			steel.addColorStop(halfTurn, '#f4f4f2');
			steel.addColorStop(halfTurn + 0.085, '#b8b8b7');
			steel.addColorStop(halfTurn + 0.18, '#dadad8');
			steel.addColorStop(halfTurn + 0.24, '#ededeb');
			steel.addColorStop(halfTurn + 0.31, '#a4a4a3');
		}

		steel.addColorStop(1, '#f4f4f2');
		context.fillStyle = steel;
		context.beginPath();
		context.arc(cx, cy, radius - lip, 0, Math.PI * 2);
		context.fill();

		if (mix < 1) {
			// Add the two weighted images so the wider native track fades out
			// while pixels shared by both silhouettes stay opaque.
			context.save();
			context.globalCompositeOperation = 'destination-in';
			context.globalAlpha = mix;
			context.fillStyle = 'black';
			context.fillRect(0, 0, width, height);
			context.globalCompositeOperation = 'lighter';
			context.globalAlpha = 1 - mix;
			context.drawImage(source, 0, 0, width, height);
			context.restore();
		}
	},
	cleanup: () => undefined,
	schema: {
		mix: {
			type: 'number',
			default: 1,
			min: 0,
			max: 1,
			step: 0.01,
			description: 'Metallic mix',
			hiddenFromList: false,
		},
		reflectionPerspective: {
			type: 'rotation-degrees',
			default: 0,
			step: 1,
			description: 'Reflection perspective',
		},
	},
	validateParams: ({mix = 1, reflectionPerspective = 0}) => {
		if (!Number.isFinite(mix) || mix < 0 || mix > 1) {
			throw new Error('Metallic mix must be between 0 and 1.');
		}

		if (!Number.isFinite(reflectionPerspective)) {
			throw new Error(
				'Reflection perspective must be a finite angle in degrees.',
			);
		}
	},
});
