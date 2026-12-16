import {expect, test} from 'vitest';
import {wrapsSingleFill} from '../drawing/opacity';
import {makeInternalState} from '../internal-state';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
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
import {captureNativeReference, compareNativePixels} from './native-reference';

const compositions = [
	wrappedOpacity,
	nestedFillOpacity,
	groupedOpacity,
	opacityGroup,
	solidOpacity,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
];
// Each frame runs a browser capture and an export. Keep their timeout and
// failure diagnostics independent even on a busy runner.
test.for(
	compositions.flatMap((composition) =>
		Array.from({length: composition.durationInFrames}, (_, frame) => ({
			composition,
			frame,
			id: composition.id,
		})),
	),
)(
	'matches native opacity for $id frame $frame',
	async ({composition, frame}, t) => {
		if (
			composition === groupedOpacity &&
			t.task.file.projectName === 'firefox'
		) {
			t.skip();
			return;
		}

		// Chromium distinguishes fractional transforms from snapped layout offsets.
		if (
			(composition === translatedOpacity ||
				composition === wrappedOpacity ||
				composition === nestedFillOpacity) &&
			t.task.file.projectName !== 'chromium'
		) {
			t.skip();
			return;
		}

		const reference = await captureNativeReference(composition, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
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
