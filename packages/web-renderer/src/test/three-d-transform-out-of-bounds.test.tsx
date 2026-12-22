import {expect, test} from 'vitest';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	RotatedCards,
	threeDTransformOutOfBounds,
} from './fixtures/three-d-transform-out-of-bounds';
import {testImage} from './utils';

test.for([false, true])(
	'culls offscreen and edge-on cards (textured=%s)',
	async (textured, t) => {
		const still = await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: {
				...threeDTransformOutOfBounds,
				component: () => <RotatedCards textured={textured} />,
			},
			allowHtmlInCanvas: false,
			frame: 0,
			inputProps: {},
		});
		const blob = await still.blob({format: 'png'});
		const {internalState} = still;

		await testImage({
			blob,
			testId: 'three-d-transform-out-of-bounds',
			allowedMismatchedPixelRatio: 0.03,
		});

		// The one visible card only needs a texture when direct projection is unavailable.
		if (
			!textured &&
			t.task.file.projectName === 'chromium' &&
			!hasHardImageEdges()
		) {
			expect(internalState.getDrawn3dPixels()).toBe(0);
			expect(internalState.getPrecomposedTiles()).toBe(0);
			return;
		}

		expect([10000, 11236]).toContain(internalState.getDrawn3dPixels());
		expect(internalState.getPrecomposedTiles()).toBe(1);
	},
);
