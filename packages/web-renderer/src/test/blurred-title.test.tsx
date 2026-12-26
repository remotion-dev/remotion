import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {blurredTitle} from './fixtures/blurred-title';

// Frame 7 still creates a filter layer even though the blur reaches zero.
// Keep the frames on one row so the filter keeps its original vertical origin.
test.runIf(server.browser === 'chromium')(
	'aligns the text mask before blurring a moving gradient',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: [1, 4, 7].map((frame) => ({composition: blurredTitle, frame})),
		});
	},
);

// The half-pixel layout origin lands on a whole output pixel at 2×.
// A hard color stop exposes which side of the glyph receives that pixel.
test.runIf(server.browser === 'chromium')(
	'aligns a split color before magnifying and blurring the title',
	async () => {
		await expectNativePixels({
			composition: {
				id: 'SplitTitle',
				width: 112,
				height: 64,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'black'}}>
						<div
							style={{
								position: 'absolute',
								left: 6.5,
								top: 4,
								width: 100,
								font: 'bold 40px/56px Arial',
								textAlign: 'center',
								color: 'transparent',
								backgroundImage: 'linear-gradient(90deg,red 50%,blue 50%)',
								backgroundClip: 'text',
								filter: 'blur(2px)',
							}}
						>
							Hi
						</div>
					</div>
				),
			},
			frame: 0,
			scale: 2,
		});
	},
);
