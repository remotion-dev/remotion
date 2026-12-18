import '../symbol-dispose';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {
	backdropFilter,
	borderedBackdrop,
	shadowedBackdrop,
	backdropFilterCases,
	colorBackdropCases,
	roundedBackdropCases,
	filteredParent,
} from './fixtures/backdrop-filter';
import {testCompositions} from './utils';

test.runIf(server.browser === 'chromium').for([
	{
		name: 'rectangular, rounded, tinted and hidden backdrop blurs',
		columns: 5,
		scenes: [...backdropFilterCases, ...roundedBackdropCases],
	},
	{
		name: 'backdrop color filters and chains',
		columns: 4,
		scenes: colorBackdropCases,
	},
])('matches $name', async ({scenes, columns}) => {
	const cases = scenes.flatMap((scene) => {
		expect(CSS.supports('backdrop-filter', scene.filter)).toBe(true);
		// Only the visibility fixture changes between frames.
		const composition = backdropFilter({scene, enabled: true});
		return (scene.mode === 'visibility' ? [0, 1] : [0]).map((frame) => ({
			composition,
			frame,
		}));
	});
	await expectNativePixels({columns, cases});
});

test.runIf(server.browser === 'chromium')(
	'paints uniform solid borders over rounded backdrop filters',
	async () => {
		await testCompositions({
			testId: 'rounded-backdrop-borders',
			scale: null,
			columns: 4,
			cases: Array.from(
				{length: borderedBackdrop.durationInFrames},
				(_, frame) => ({composition: borderedBackdrop, frame}),
			),
		});
	},
);

// An otherwise empty filtered parent establishes a backdrop root. The
// panel cannot sample the stripes outside it or apply brightness to them.
test.runIf(server.browser === 'chromium')(
	'keeps the backdrop inside a filtered parent',
	async () => {
		await expectNativePixels({composition: filteredParent, frame: 0, scale: 1});
	},
);

test.runIf(server.browser === 'chromium')(
	'paints shadows on rounded backdrop filters',
	async () => {
		await expectNativePixels({
			columns: 4,
			cases: Array.from(
				{length: shadowedBackdrop.durationInFrames},
				(_, frame) => ({composition: shadowedBackdrop, frame}),
			),
		});
	},
);
