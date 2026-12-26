import '../symbol-dispose';
import {Img} from 'remotion';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {makePattern} from './fixtures/image-downscale';

test.runIf(server.browser === 'chromium')(
	'samples rotated photos inside the mask',
	async () => {
		const src = makePattern(true);
		const variants = [
			'gradient',
			'clip',
			'composited child',
			'fractional origin',
			'fractional cover',
			'caption',
		];
		// The opaque interior isolates photo sampling from antialiased mask edges.
		await expectNativePixels({
			columns: 3,
			cases: variants.map((variant, index) => {
				const angle = variant === 'clip' ? -15 : 15;

				const gradient = angle > 0;
				return {
					frame: 0,
					composition: {
						width: 48,
						height: 48,
						durationInFrames: 1,
						fps: 30,
						id: 'RotatedPhoto' + index,
						component: () => {
							return (
								<div
									style={{
										position: 'absolute',
										left: variant.startsWith('fractional') ? -167.5 : -168,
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
												variant === 'composited child'
													? 'translateZ(0)'
													: 'none',
											objectFit:
												variant === 'fractional cover' ? 'cover' : 'fill',
											width: '100%',
											height: '100%',
										}}
									/>
									{variant === 'caption' ? (
										<div style={{position: 'absolute', bottom: 0}}>Caption</div>
									) : null}
								</div>
							);
						},
					},
				};
			}),
		});
	},
);
