import '../symbol-dispose';
import {Img} from 'remotion';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {makePattern} from './fixtures/image-downscale';

test
	.runIf(server.browser === 'chromium')
	.each(['gradient', 'clip', 'composited child', 'fractional origin'])(
	'samples a rotated photo inside the mask (%s)',
	async (variant) => {
		const angle = variant === 'clip' ? -15 : 15;

		const gradient = angle > 0;
		const src = makePattern(true);
		// Compare the opaque interior of a rotated striped photo. The mask
		// edges stay outside the viewport so this isolates image sampling.
		await expectNativePixels({
			scale: 1,
			frame: 0,
			composition: {
				width: 48,
				height: 48,
				durationInFrames: 1,
				fps: 30,
				id: gradient ? 'GradientPhoto' : 'ClippedPhoto',
				component: () => {
					return (
						<div
							style={{
								position: 'absolute',
								left: variant === 'fractional origin' ? -167.5 : -168,
								top: -96,
								width: 384,
								height: 240,
								transform: 'rotate(' + angle + 'deg)',
								...(gradient
									? {
											maskImage:
												'linear-gradient(90deg, transparent,black 20%,black 80%,transparent)',
										}
									: {clipPath: 'inset(4px round 8px)'}),
							}}
						>
							<Img
								src={src}
								style={{
									transform:
										variant === 'composited child' ? 'translateZ(0)' : 'none',
									width: '100%',
									height: '100%',
								}}
							/>
						</div>
					);
				},
			},
		});
	},
);
