import {test} from 'vitest';
import {supportsProjectedGroups} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectExactPixels} from './expect-native-pixels';
import {roundedPlanes} from './fixtures/rounded-planes';
import {captureNativeReference} from './native-reference';

const render = async (frame: number) =>
	(
		await renderStillOnWeb({
			composition: roundedPlanes,
			frame,
			inputProps: {},
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
		})
	).blob({format: 'png'});

const native = (frame: number) =>
	captureNativeReference(roundedPlanes, frame, {omitBackground: false});

// The two positions paint identically within each renderer. Compare placement
// separately from differences in edge sampling between WebGL and Chrome.
test.runIf(supportsProjectedGroups(navigator.userAgent)).each([1, 6])(
	'keeps nested rounded cards aligned with the snapped layout at frame %i',
	async (frame) => {
		const snapped = frame + 8;
		await expectExactPixels(
			roundedPlanes,
			await native(snapped),
			await native(frame),
		);
		await expectExactPixels(
			roundedPlanes,
			await render(snapped),
			await render(frame),
		);
	},
);
