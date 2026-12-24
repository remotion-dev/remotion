import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {getElementsNeedingIsolation} from '../drawing/isolation';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels, expectNativePixels} from './expect-native-pixels';
import '../symbol-dispose';
import {
	blendModes,
	blendModesBackdrop,
	blendModesSource,
	blendedCard,
	mixBlendModeAllModes,
	mixBlendModeGroups,
} from './fixtures/mix-blend-mode';

const getPixel = (
	context: OffscreenCanvasRenderingContext2D | null,
	x: number,
	y: number,
) => {
	return Array.from(context!.getImageData(x, y, 1, 1).data);
};

const expectPixel = (actual: number[], expected: number[]) => {
	for (let i = 0; i < 4; i++) {
		expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(2);
	}
};

test('should apply every mix-blend-mode', async () => {
	const canvas = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: mixBlendModeAllModes,
			frame: 0,
			inputProps: {},
		})
	).canvas();
	const context = canvas.getContext('2d');

	for (let i = 0; i < blendModes.length; i++) {
		const reference = new OffscreenCanvas(1, 1).getContext('2d')!;
		reference.fillStyle = blendModesBackdrop;
		reference.fillRect(0, 0, 1, 1);
		reference.globalCompositeOperation = blendModes[i];
		reference.fillStyle = blendModesSource;
		reference.fillRect(0, 0, 1, 1);

		expectPixel(getPixel(context, i * 40 + 20, 20), getPixel(reference, 0, 0));
	}
});

test('should blend groups and respect isolation', async () => {
	const canvas = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: mixBlendModeGroups,
			frame: 0,
			inputProps: {},
		})
	).canvas();
	const context = canvas.getContext('2d');

	// red multiplied with gray
	expectPixel(getPixel(context, 50, 50), [128, 0, 0, 255]);
	// yellow multiplied with gray
	expectPixel(getPixel(context, 150, 25), [128, 128, 0, 255]);
	// cyan child multiplied with gray, not with its yellow parent
	expectPixel(getPixel(context, 150, 75), [0, 128, 128, 255]);
	// isolation: isolate
	expectPixel(getPixel(context, 250, 50), [255, 0, 0, 255]);
	// red multiplied with white inside the group, then faded over gray
	expectPixel(getPixel(context, 350, 50), [191, 64, 64, 255]);
	// transform
	expectPixel(getPixel(context, 450, 50), [255, 0, 0, 255]);
	// no stacking context, blends with the backdrop
	expectPixel(getPixel(context, 550, 50), [128, 0, 0, 255]);
	// red screened with gray
	expectPixel(getPixel(context, 650, 50), [255, 128, 128, 255]);
});

test.runIf(server.browser === 'chromium')(
	'keeps blended faces in the card’s 3D context and isolates them from the page',
	async () => {
		await expectNativePixels({
			columns: 2,
			// The nested faces must not blend with the outer red background.
			cases: [0, 1, 6, 7].map((frame) => ({composition: blendedCard, frame})),
		});
	},
);

// Each visible face blends against a transparent card, so screen must
// preserve the same orientation and colors as normal compositing.
test.each([0, 1])('isolates a flipped card at frame %i', async (frame) => {
	const [blend, normal] = await renderFramesOnWeb({
		composition: blendedCard,
		frames: [frame, frame + 3],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	await expectExactPixels(
		blendedCard,
		await normal.blob({format: 'png'}),
		await blend.blob({format: 'png'}),
	);
});

test.each(['root', 'descendant'])(
	'retains backdrop input for a filtered %s in a blended 3D group',
	(location) => {
		const root = document.createElement('div');
		const card = document.createElement('div');
		card.style.transformStyle = 'preserve-3d';
		card.style.transform = 'rotateY(30deg)';
		const face = document.createElement('div');
		face.style.mixBlendMode = 'screen';
		const panel = document.createElement('div');
		card.append(face, panel);
		root.append(card);
		document.body.append(root);
		try {
			const filtered = location === 'root' ? card : panel;
			filtered.style.backdropFilter = 'blur(8px)';
			const projectedGroups = new Set<Node>();
			const isolated = getElementsNeedingIsolation({
				rootElement: root,
				interleavedGroups: new WeakSet(),
				projectedGroups,
				visibility: null,
				acceptNode: () => NodeFilter.FILTER_ACCEPT,
			});
			expect(isolated.has(card)).toBe(true);
			expect(projectedGroups.has(card)).toBe(false);
		} finally {
			root.remove();
		}
	},
);
