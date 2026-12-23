import {useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';
import {countNativePixels} from './native-reference';

// The top and bottom of the wipe extend beyond the video viewport.
// Its straight edge still cuts through the moving picture.
const Wipe = () => {
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					inset: 0,
					background: '#271961',
					clipPath: 'inset(0 25% 0 0 round 4px)',
					transform: 'scale(1.25)',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const source = document.createElement('canvas');
						source.width = 512;
						source.height = 256;
						const ctx = source.getContext('2d')!;
						ctx.fillStyle = '#26387c';
						ctx.fillRect(0, 0, 512, 256);
						ctx.fillStyle = '#fb5';
						for (let x = 0; x < 512; x += 13) ctx.fillRect(x, 0, 4, 256);
						canvas
							.getContext('2d')!
							.drawImage(source, 0, 0, canvas.width, canvas.height);
					}}
					width={frame === 0 ? 512 : 256}
					height={frame === 0 ? 256 : 128}
					style={{
						display: 'block',
						width: '100%',
						height: '100%',
						objectFit: 'cover',
					}}
				/>
			</div>
		</div>
	);
};

const composition = {
	id: 'RoundedVideoZoom',
	component: Wipe,
	width: 128,
	height: 64,
	durationInFrames: 2,
	fps: 30,
};
test.runIf(server.browser === 'chromium')(
	'keeps fitted canvas detail under a scaled rounded inset',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition,
					frame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// Accelerated Chromium first samples this 4x bitmap at 2x.
		// Software Chromium samples the original directly.
		const original = await render(0);
		const downsampled = await render(1);
		if (hasHardImageEdges()) {
			expect(
				(await countNativePixels(original, downsampled)).mismatchedPixels,
			).toBeGreaterThan(0);
		} else {
			await expectExactPixels(composition, downsampled, original);
		}
	},
);
