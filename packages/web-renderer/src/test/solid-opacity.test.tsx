import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {wrapsSingleFill} from '../drawing/opacity';
import {makeInternalState} from '../internal-state';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {
	canvasTint,
	wrappedOpacity,
	nestedFillOpacity,
	groupedOpacity,
	solidOpacity,
	opacityGroup,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
} from './fixtures/solid-opacity';

test('composites solid and overlapping fills, clips and outlines', async () => {
	// Each solid-opacity frame already crosses ten colors with ten opacities.
	await expectNativePixels({
		columns: 3,
		cases: [
			{composition: opacityGroup, frame: 0},
			{composition: clippedFill, frame: 0},
			{composition: outlinedFill, frame: 0},
			{composition: mixedOpacity, frame: 0},
			{composition: solidOpacity, frame: 0},
			{composition: solidOpacity, frame: 1},
			// Keep the 160px samples together on the third row. Later
			// tiles can round fractional opacity differently in Chromium.
			...(server.browser === 'chromium'
				? [
						{composition: wrappedOpacity, frame: 0},
						{composition: wrappedOpacity, frame: 7},
						{composition: groupedOpacity, frame: 1},
					]
				: []),
			{composition: solidOpacity, frame: 7},
			{composition: canvasTint, frame: 0},
			{composition: canvasTint, frame: 1},
			{composition: canvasTint, frame: 2},
			{composition: canvasTint, frame: 3},
			{composition: canvasTint, frame: 4},
		],
	});
});

// Group opacity can round differently inside an isolated WebKit layer.
test.runIf(server.browser === 'webkit')(
	'composites overlapping children as a group',
	async () => {
		await expectNativePixels({composition: groupedOpacity, frame: 1, scale: 1});
	},
);

// Chromium distinguishes fractional transforms from snapped layout offsets.
test.runIf(server.browser === 'chromium')(
	'composites translated and nested fills at fractional offsets',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [
				{composition: translatedOpacity, frame: 0},
				{composition: nestedFillOpacity, frame: 1},
			],
		});
	},
);

test('only distributes opacity through wrappers that do not paint', () => {
	using state = makeInternalState();
	const group = document.createElement('div');
	const wrapper = document.createElement('div');
	const fill = document.createElement('div');
	group.style.opacity = '0.4';
	fill.style.backgroundColor = 'blue';
	fill.style.visibility = 'visible';
	wrapper.append(fill);
	group.append(wrapper);
	document.body.append(group);
	try {
		const single = () =>
			wrapsSingleFill(group, getComputedStyle(group), state.visibility);
		expect(single()).toBe(true);
		wrapper.style.backgroundColor = 'red';
		expect(single()).toBe(false);
		wrapper.style.visibility = 'hidden';
		state.visibility.set(wrapper, getComputedStyle(wrapper).visibility);
		expect(single()).toBe(true);
		wrapper.style.overflow = 'hidden';
		expect(single()).toBe(false);
		wrapper.style.overflow = 'visible';
		wrapper.append(fill.cloneNode());
		expect(single()).toBe(false);
	} finally {
		group.remove();
	}
});
