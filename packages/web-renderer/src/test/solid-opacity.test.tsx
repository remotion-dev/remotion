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

test.for([
	wrappedOpacity,
	nestedFillOpacity,
	groupedOpacity,
	opacityGroup,
	solidOpacity,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
])('matches native opacity for $id', async (composition, t) => {
	if (composition === groupedOpacity && t.task.file.projectName === 'firefox') {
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

	for (let frame = 0; frame < composition.durationInFrames; frame++) {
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
