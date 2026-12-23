import {Img, useCurrentFrame} from 'remotion';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';

const image = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 328;
	canvas.height = 592;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, 328, 592);
	ctx.fillStyle = 'white';
	for (let i = 0; i < 328; i += 32) ctx.fillRect(i, 0, 16, 592);
	return canvas.toDataURL();
};

const src = image();
const TiltedPhoto = () => {
	// Double the layout size and halve the transform for the reference.
	// It projects the original image without a downsampling pass.
	const density = useCurrentFrame() === 0 ? 1 : 2;
	return (
		<div
			style={{
				position: 'absolute',
				left: 64 - 82 * density,
				top: 64 - 148 * density,
				width: 164 * density,
				height: 296 * density,
				overflow: 'hidden',
				transform: `perspective(570px) rotateY(20deg) scale(${1.375 / density})`,
			}}
		>
			<Img
				src={src}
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
	durationInFrames: 2,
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
	},
);
