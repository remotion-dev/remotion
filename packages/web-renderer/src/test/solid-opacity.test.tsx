import {expect, test} from 'vitest';
import {wrapsSingleFill} from '../drawing/opacity';
import {makeInternalState} from '../internal-state';
import '../symbol-dispose';
import {
	canvasTint,
	clippedFill,
	groupedOpacity,
	mixedOpacity,
	nestedFillOpacity,
	opacityGroup,
	outlinedFill,
	solidOpacity,
	translatedOpacity,
	wrappedOpacity,
} from './fixtures/solid-opacity';
import {hiddenOpacityGroup} from './fixtures/stylesheet-visibility';
import {renderOpaquePixels} from './utils';

const white = [255, 255, 255];
const blue = [0, 0, 255];
const red = [255, 0, 0];
const backdrop = [20, 84, 221];

const blend = (fill: number[], background: number[], opacity: number) =>
	fill.map((value, i) =>
		Math.round(value * opacity + background[i] * (1 - opacity)),
	);

test('composites solid, wrapped and overlapping fills over different backdrops', async () => {
	const colors = [
		blue,
		[0, 0, 0],
		red,
		white,
		[0, 128, 0],
		backdrop,
		[2, 2, 2],
		[3, 3, 3],
		[254, 254, 254],
		[221, 221, 221],
	];
	const opacities = [0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.9];
	for (const [composition, frame] of [
		[solidOpacity, 0],
		[solidOpacity, 1],
		[solidOpacity, 7],
		[wrappedOpacity, 0],
		[wrappedOpacity, 7],
		[groupedOpacity, 1],
	] as const) {
		const {check} = await renderOpaquePixels(composition, frame, 2);
		const background = frame === 1 ? backdrop : white;
		// Frame 7 offsets each box by 0.6px. A wrapper must not move its edge.
		const left = frame === 7 ? 1 : 0;
		for (const [row, opacity] of opacities.entries()) {
			const y = row * 16 + 8;
			if (left) check(0, y, white);
			for (const [column, color] of colors.entries()) {
				const translucent = composition === wrappedOpacity && column % 2 === 1;
				const fill = translucent
					? blend([17, 25, 120], background, opacity * 0.4)
					: blend(color, background, opacity);
				const x = left + column * 16;
				check(x, y, fill);
				// The red inset covers the first fill before the group fades.
				if (composition === groupedOpacity) {
					check(x + 8, y, blend(red, background, opacity));
				}
			}
		}
	}
});

test('applies opacity once to a group and preserves clips, outlines and siblings', async () => {
	const fadedBlue = blend(blue, white, 0.4);
	const fadedRed = blend(red, white, 0.4);
	const {check: group} = await renderOpaquePixels(opacityGroup, 0, 2);
	group(20, 20, fadedBlue);
	group(80, 20, fadedBlue);
	group(104, 44, fadedRed); // Overlap
	group(140, 80, fadedRed); // Red only
	group(20, 130, red);

	const {check: clip} = await renderOpaquePixels(clippedFill, 0, 2);
	clip(47, 24, fadedBlue);
	clip(48, 24, red);
	const {check: outline} = await renderOpaquePixels(outlinedFill, 0, 2);
	outline(9, 24, fadedBlue);
	outline(10, 24, fadedRed);
	const {check: mixed} = await renderOpaquePixels(mixedOpacity, 0, 2);
	mixed(20, 20, blend(backdrop, [0, 0, 0], 0.5));
	mixed(72, 20, red);

	// Only the visible blue descendant paints through the hidden wrappers.
	const {check: visible} = await renderOpaquePixels(hiddenOpacityGroup, 0, 1);
	visible(7, 20, white);
	visible(8, 20, fadedBlue);
	visible(39, 20, fadedBlue);
	visible(40, 20, white);
	visible(20, 40, white);
	visible(20, 72, white);
});

test('combines background alpha with opacity over a canvas or a solid color', async () => {
	const tint = [102, 34, 54];
	const base = [53, 97, 180];
	for (const [frame, opacity] of [1, 1, 0.6, 1, 0.35].entries()) {
		const {check} = await renderOpaquePixels(canvasTint, frame, 2);
		const stripe = frame % 2 === 0 ? [255, 255, 170] : base;
		for (const [row, alpha] of [0.125, 0.33, 0.5, 0.75].entries()) {
			check(0, row * 40 + 20, blend(tint, stripe, alpha * opacity));
			check(2, row * 40 + 20, blend(tint, base, alpha * opacity));
		}
	}
});

test('composites translated and nested fills at fractional offsets', async () => {
	const {check, read} = await renderOpaquePixels(translatedOpacity, 0, 2);
	const fadedBlue = blend(blue, white, 0.4);
	// Layout snaps to a whole pixel. A translation retains fractional coverage.
	check(8, 20, white);
	check(9, 20, fadedBlue);
	check(40, 20, fadedBlue);
	check(41, 20, white);
	check(56, 20, blend(blue, white, 0.4 * 0.4));
	check(57, 20, fadedBlue);
	check(88, 20, blend(blue, white, 0.4 * 0.6));
	for (const x of [112, 160, 208]) {
		check(x, 20, fadedBlue);
	}

	const panel = [23, 107, 221];
	check(244, 10, blend([254, 197, 64], white, 0.5));
	check(300, 10, panel);
	check(360, 10, blend([249, 76, 126], panel, 0.5 * 0.7));

	// Inverting the backdrop swaps the colors but preserves their contrast.
	// The scaled panel must retain 75% of the contrast across both edges.
	const [r, g, b] = read(22, 93);
	expect(Math.abs(r - b) / 255).toBeCloseTo(0.75, 2);
	check(75, 93, [b, g, r]);
	check(135, 93, [r, g, b]);

	const {check: nested} = await renderOpaquePixels(nestedFillOpacity, 1, 2);
	const opacities = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95];
	for (const [column, opacity] of opacities.entries()) {
		const expected = blend([239, 141, 37], [30, 53, 89], opacity);
		nested(column * 32 + 8, 16, expected);
		// A visible descendant of a hidden wrapper still receives group opacity.
		nested(column * 32 + 8, 96, expected);
	}
});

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
