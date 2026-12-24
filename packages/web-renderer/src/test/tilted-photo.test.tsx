import {Img, useCurrentFrame} from 'remotion';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';

const image = (density: number, clear = false, horizontal = false) => {
	const canvas = document.createElement('canvas');
	canvas.width = 164 * density;
	canvas.height = 296 * density;
	const ctx = canvas.getContext('2d')!;
	ctx.scale(density / 2, density / 2);
	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, 328, 592);
	ctx.fillStyle = 'white';
	if (horizontal) {
		for (let i = 0; i < 592; i += 32) ctx.fillRect(0, i, 328, 16);
	} else {
		for (let i = 0; i < 328; i += 32) ctx.fillRect(i, 0, 16, 592);
	}

	if (clear) ctx.clearRect(0, 0, 328, 592);
	return canvas.toDataURL();
};

const src = image(2);
const transparent = image(2, true);
const lowResolution = image(1);
const horizontalFull = image(2, false, true);
const horizontalLow = image(1, false, true);
const TiltedPhoto = () => {
	// Double the layout size and halve the transform for the reference.
	// It projects the original image without a downsampling pass.
	const frame = useCurrentFrame();
	if (frame === 4 || frame === 5) {
		// A transparent image must leave the filtered backdrop visible.
		return (
			<div style={{position: 'absolute', inset: 0, background: '#ff0000'}}>
				<div
					style={{
						position: 'absolute',
						left: -18,
						top: -84,
						width: 164,
						height: 296,
						transform: 'perspective(570px) rotateY(20deg) scale(1.375)',
						backdropFilter: 'brightness(0.5)',
					}}
				>
					{frame === 4 ? (
						<Img
							src={transparent}
							style={{width: '100%', height: '100%', display: 'block'}}
						/>
					) : null}
				</div>
			</div>
		);
	}

	const pitch = frame >= 6;
	const index = pitch ? frame - 6 : frame;
	const density = index === 1 ? 2 : 1;
	const angle = index < 2 ? 20 : -20;
	const turn = pitch ? `rotateX(${-angle}deg)` : `rotateY(${angle}deg)`;
	const full = pitch ? horizontalFull : src;
	const low = pitch ? horizontalLow : lowResolution;
	return (
		<div
			style={{
				position: 'absolute',
				left: 64 - 82 * density,
				top: 64 - 148 * density,
				width: 164 * density,
				height: 296 * density,
				overflow: 'hidden',
				transform: `perspective(570px) ${turn} scale(${1.375 / density})`,
			}}
		>
			<Img
				src={index === 3 ? low : full}
				style={{
					width: '100%',
					height: '100%',
					objectFit: 'cover',
					display: 'block',
				}}
			/>
		</div>
	);
};

const composition = {
	id: 'TiltedPhoto',
	width: 128,
	height: 128,
	component: TiltedPhoto,
	durationInFrames: 10,
	fps: 30,
};
test.runIf(server.browser === 'chromium')(
	'preserves image detail on tilted planes',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition,
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		await expectExactPixels(composition, await render(1), await render(0));
		// Chromium samples the top left of the layer even when the
		// opposite edge is closer. At -20° it keeps a 1x bitmap.
		await expectExactPixels(composition, await render(3), await render(2));
		await expectExactPixels(composition, await render(5), await render(4));
		// A negative X rotation brings the top edge toward the camera.
		await expectExactPixels(composition, await render(7), await render(6));
		await expectExactPixels(composition, await render(9), await render(8));
	},
);
